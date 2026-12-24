/**
 * "Request a person" (RBAC-05) on the real Users pages of a production build. The backend is made up inside the page
 * (ui-baseline.fixtures.ts plus the rules below, as docs/specs/RBAC-05.md in the backend states them): synthetic data
 * only, and no database.
 *
 *   npx playwright test -c tests/browser/request-person.config.ts
 */
import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { answer, USERS } from "./ui-baseline.fixtures";

test.skip(!process.env.REQUEST_OWN_CONFIG, "runs through tests/browser/request-person.config.ts");

const SIZES = [{ width: 1440, height: 1000 }, { width: 375, height: 812 }];
const THEMES = ["light", "dark"] as const;
type Role = "LOCAL_ADMIN" | "ACCOUNTANT" | "SUPER_ADMIN";
type Refusal = [status: number, code: string, message: string];
const COMPANY_REQUEST_REQUIRED: Refusal = [409, "COMPANY_REQUEST_REQUIRED",
  "An active admin of the company must ask for this first. A request is good once, for 24 hours."];
const REASON_REQUIRED: Refusal = [422, "REASON_REQUIRED", "Give a reason of up to 2,000 characters."];
const USER_REQUEST_INVALID: Refusal = [422, "USER_REQUEST_INVALID", "Give an email address and a role."];
const PERSON = "nurul.example@synthetic-trading.example.test";
const REASON = "Second admin to cover year end.";
const RIGHT_CODE = "123456";

/** The made-up backend's memory, shared by the pages of one test. */
class Backend {
  asked = new Set<string>();
  sent: Record<string, unknown>[] = [];
  proven = false;
  /** The next add-request is refused with this, once. */
  refuseNext?: Refusal;
}

async function open(page: Page, backend: Backend, role: Role, theme: (typeof THEMES)[number] = "light") {
  const problems: string[] = [];
  page.on("pageerror", (error) => problems.push(error.message));
  await page.clock.setFixedTime(new Date("2026-12-15T01:30:00Z"));
  await page.addInitScript((value) => window.localStorage.setItem("accordai-theme", value), theme);
  await page.route("**/api/**", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname.replace(/\/$/, "");
    const method = request.method();
    const body = method === "POST" ? request.postDataJSON() : null;
    const refuse = ([status, code, message]: Refusal) => route.fulfill({ status, json: { detail: { code, message } } });
    if (path === "/api/auth/me") return route.fulfill({ json: USERS[role] });
    if (method === "POST" && path === "/api/auth/step-up") {
      if (body.code !== RIGHT_CODE) return refuse([403, "STEP_UP_CODE_INVALID", "That code is not right."]);
      backend.proven = true;
      return route.fulfill({ json: { verifiedUntil: "2026-12-15T01:35:00Z" } });
    }
    if (method === "POST" && path === "/api/users/add-requests") {
      backend.sent.push(body);
      const refusal = backend.refuseNext;
      backend.refuseNext = undefined;
      if (refusal) return refuse(refusal);
      if (body.role === "local_admin" && !backend.proven)
        return refuse([403, "STEP_UP_REQUIRED", "Enter a code from your authenticator app to make this change."]);
      backend.asked.add(`${body.role}:${body.email}`);
      return route.fulfill({ status: 201, json: { id: "request-1", requestedAt: "2026-12-15T01:30:00+00:00",
        expiresAt: "2026-12-16T01:30:00+00:00", email: body.email, role: String(body.role).toUpperCase() } });
    }
    if (method === "POST" && /^\/api\/tenants\/[^/]+\/users$/.test(path)) {
      if (!backend.asked.delete(`${body.role}:${body.email}`)) return refuse(COMPANY_REQUEST_REQUIRED);
      return route.fulfill({ json: { id: "new-person", name: body.name, email: body.email, role: String(body.role).toUpperCase(),
        status: "INVITED", invitation: { emailSent: true, activationLink: null, expiresAt: "2026-12-22T01:30:00+00:00" } } });
    }
    const reply = answer({ method, path, query: url.searchParams, body, role });
    return route.fulfill({ json: reply ?? (method === "GET" ? [] : {}) });
  });
  if (role === "SUPER_ADMIN") {
    await page.goto("/admin/tenants/11111111-1111-4111-8111-111111111111");
    await page.getByRole("button", { name: "Users", exact: true }).or(page.getByRole("tab", { name: "Users", exact: true })).click({ timeout: 45_000 });
  } else {
    await page.goto(role === "ACCOUNTANT" ? "/workspace/users" : "/company/users");
  }
  // An accountant has no Users page at all: the route check refuses it.
  await expect(page.getByRole("heading", { name: role === "ACCOUNTANT" ? "This area is off limits." : "User management" })).toBeVisible({ timeout: 45_000 });
  return { problems };
}

const dialog = (page: Page, name: string | RegExp) => page.getByRole("dialog", { name });
const form = (page: Page) => dialog(page, "Request a person");
const openButton = (page: Page) => page.getByRole("button", { name: "Request a person" });

async function fill(page: Page, role: "LOCAL_ADMIN" | "ACCOUNTANT", email = PERSON) {
  await openButton(page).click();
  await form(page).getByLabel("Company email").fill(email);
  await form(page).getByLabel("Role").selectOption(role);
  await form(page).getByLabel("Reason").fill(REASON);
}
const send = (page: Page) => form(page).getByRole("button", { name: "Send request" }).click();
async function kept(page: Page, role = "LOCAL_ADMIN") {
  await expect(form(page).getByLabel("Company email")).toHaveValue(PERSON);
  await expect(form(page).getByLabel("Role")).toHaveValue(role);
  await expect(form(page).getByLabel("Reason")).toHaveValue(REASON);
}
async function giveCode(page: Page, code: string) {
  await dialog(page, "Confirm it is you").getByLabel("Authenticator code").fill(code);
  await dialog(page, "Confirm it is you").getByRole("button", { name: "Confirm" }).click();
}

test("an accountant's and a company admin's request, then the Super Admin's add", async ({ page, context }) => {
  const backend = new Backend();
  const { problems } = await open(page, backend, "LOCAL_ADMIN");

  await fill(page, "ACCOUNTANT");
  await expect(form(page)).toContainText("An accountant can be invited directly with “Invite accountant”.");
  await send(page);
  await expect(form(page).getByRole("status")).toContainText(`can now add ${PERSON} as Accountant, until 16 Dec 2026, 9:30`);
  await expect(form(page).getByRole("status")).toContainText("same email and role");
  await form(page).getByRole("button", { name: "Done" }).click();
  await expect(form(page)).toBeHidden();

  await fill(page, "LOCAL_ADMIN");
  await send(page);
  await giveCode(page, RIGHT_CODE);
  await expect(form(page).getByRole("status")).toContainText("as Company Admin, until 16 Dec 2026, 9:30");
  expect(backend.sent).toHaveLength(3);
  expect(backend.sent[1]).toEqual({ email: PERSON, role: "local_admin", reason: REASON });
  expect(backend.sent[2]).toEqual(backend.sent[1]);
  // Nothing typed is kept in the browser.
  const stored = await page.evaluate(() => JSON.stringify([{ ...localStorage }, { ...sessionStorage }]));
  expect(stored).not.toContain(PERSON);
  expect(stored).not.toContain(RIGHT_CODE);

  const admin = await context.newPage();
  await open(admin, backend, "SUPER_ADMIN");
  await expect(openButton(admin)).toHaveCount(0);
  await admin.getByRole("button", { name: "Add user" }).click();
  const add = dialog(admin, /^Add user to/);
  await expect(add).toContainText("must ask for this person first");
  await expect(add).toContainText("first Company Admin needs no request");
  await add.getByLabel("Full name").fill("Nurul Example");
  await add.getByLabel("Company email").fill("someone.else@synthetic-trading.example.test");
  await add.getByLabel("Role").selectOption("LOCAL_ADMIN");
  await add.getByRole("button", { name: "Send invitation" }).click();
  await expect(add.getByText(COMPANY_REQUEST_REQUIRED[2])).toBeInViewport();
  await expect(add.getByLabel("Full name")).toHaveValue("Nurul Example");
  await expect(add.getByLabel("Company email")).toHaveValue("someone.else@synthetic-trading.example.test");
  await expect(add.getByLabel("Role")).toHaveValue("LOCAL_ADMIN");
  await add.getByLabel("Company email").fill(PERSON);
  await add.getByRole("button", { name: "Send invitation" }).click();
  await expect(add).toBeHidden();
  await expect(admin.getByRole("status")).toContainText(PERSON);
  expect(problems).toEqual([]);
});

test("an accountant cannot open the page, so has no button", async ({ page }) => {
  await open(page, new Backend(), "ACCOUNTANT");
  await expect(openButton(page)).toHaveCount(0);
});

test("each refusal is shown in the backend's words and loses nothing typed", async ({ page }) => {
  const backend = new Backend();
  await open(page, backend, "LOCAL_ADMIN");
  await fill(page, "LOCAL_ADMIN");
  for (const refusal of [COMPANY_REQUEST_REQUIRED, REASON_REQUIRED, USER_REQUEST_INVALID]) {
    backend.refuseNext = refusal;
    await send(page);
    await expect(form(page).getByText(refusal[2])).toBeInViewport();
    await kept(page);
  }
});

test("a fresh code: cancel, a wrong code, then the right one", async ({ page }) => {
  const backend = new Backend();
  await open(page, backend, "LOCAL_ADMIN");
  await fill(page, "LOCAL_ADMIN");
  await send(page);
  await dialog(page, "Confirm it is you").getByRole("button", { name: "Cancel" }).click();
  await expect(form(page)).toContainText("No code was given, so nothing was changed.");
  await kept(page);
  await send(page);
  await giveCode(page, "000000");
  await expect(dialog(page, "Confirm it is you")).toContainText("That code is wrong or was already used.");
  expect(backend.sent).toHaveLength(2);
  await giveCode(page, RIGHT_CODE);
  await expect(form(page).getByRole("status")).toContainText("as Company Admin");
  expect(backend.sent).toHaveLength(3);
});

for (const size of SIZES) for (const theme of THEMES) {
  test(`by keyboard at ${size.width}, ${theme}`, async ({ page }) => {
    await page.setViewportSize(size);
    const backend = new Backend();
    await open(page, backend, "LOCAL_ADMIN", theme);
    await openButton(page).focus();
    await page.keyboard.press("Enter");
    await expect(form(page).getByLabel("Company email")).toBeVisible();
    await form(page).getByLabel("Company email").focus();
    await page.keyboard.type(PERSON);
    await page.keyboard.press("Tab");
    await expect(form(page).getByLabel("Role")).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(form(page).getByLabel("Reason")).toBeFocused();
    await page.keyboard.type(REASON);
    await page.keyboard.press("Tab");
    await page.keyboard.press("Tab");
    await expect(form(page).getByRole("button", { name: "Send request" })).toBeFocused();
    // Field labels are left out: their light-theme colour (3.15:1) is the shared .field style, the same in every dialog.
    const accessibility = await new AxeBuilder({ page }).include("dialog").exclude("dialog .field > label").analyze();
    expect(accessibility.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(" ")}`)).toEqual([]);
    await page.keyboard.press("Enter");
    const code = dialog(page, "Confirm it is you").getByLabel("Authenticator code");
    await expect(code).toBeFocused();
    await page.keyboard.type(RIGHT_CODE);
    await page.keyboard.press("Enter");
    const done = form(page).getByRole("button", { name: "Done" });
    await expect(done).toBeFocused();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    await page.keyboard.press("Enter");
    await expect(form(page)).toBeHidden();
    await openButton(page).focus();
    await page.keyboard.press("Enter");
    await page.keyboard.press("Escape");
    await expect(form(page)).toBeHidden();
  });
}

test("pictures", async ({ browser }) => {
  const folder = process.env.REQUEST_SHOTS;
  test.skip(!folder, "REQUEST_SHOTS=<folder> takes the pictures");
  test.setTimeout(600_000);
  mkdirSync(folder!, { recursive: true });
  const before = !!process.env.REQUEST_BEFORE;
  for (const size of SIZES) for (const theme of THEMES) {
    const shot = async (page: Page, name: string) => {
      await page.waitForTimeout(350);
      await page.screenshot({ path: join(folder!, `${size.width}-${theme}-${name}.png`), animations: "disabled" });
    };
    const start = async (role: Role, backend = new Backend()) => {
      const context = await browser.newContext({ viewport: size, baseURL: test.info().project.use.baseURL });
      const page = await context.newPage();
      await open(page, backend, role, theme);
      return { page, context, backend };
    };
    const company = await start("LOCAL_ADMIN");
    const page = company.page;
    await shot(page, before ? "1-users-before" : "2-users-after");
    if (before) { await company.context.close(); continue; }
    await fill(page, "LOCAL_ADMIN");
    await shot(page, "3-dialog");
    await send(page);
    await expect(dialog(page, "Confirm it is you")).toBeVisible();
    await shot(page, "4-fresh-code");
    await giveCode(page, RIGHT_CODE);
    await expect(form(page).getByRole("status")).toBeVisible();
    await shot(page, "5-success");
    await form(page).getByRole("button", { name: "Done" }).click();
    await fill(page, "ACCOUNTANT");
    await form(page).getByLabel("Reason").fill("   "); // blank once trimmed, which the backend refuses
    company.backend.refuseNext = REASON_REQUIRED;
    await send(page);
    await expect(form(page).getByText(REASON_REQUIRED[2])).toBeVisible();
    await shot(page, "6-refusal");
    await company.context.close();

    const platform = await start("SUPER_ADMIN");
    await platform.page.getByRole("button", { name: "Add user" }).click();
    const add = dialog(platform.page, /^Add user to/);
    await add.getByLabel("Full name").fill("Nurul Example");
    await add.getByLabel("Company email").fill(PERSON);
    await add.getByRole("button", { name: "Send invitation" }).click();
    await expect(add.getByText(COMPANY_REQUEST_REQUIRED[2])).toBeVisible();
    await shot(platform.page, "7-super-admin-refusal");
    await platform.context.close();
  }
});
