import { test, expect } from "@playwright/test";
import { createHmac } from "node:crypto";
import { needsRealBackend, state } from "./real-backend";

function totp(secret: string) {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  let bits = "";
  for (const char of secret.replace(/\s/g, "").toUpperCase()) bits += alphabet.indexOf(char).toString(2).padStart(5, "0");
  const bytes = Buffer.alloc(Math.floor(bits.length / 8));
  for (let i = 0; i < bytes.length; i++) bytes[i] = parseInt(bits.slice(i * 8, i * 8 + 8), 2);
  const counter = Math.floor(Date.now() / 1000 / 30);
  const message = Buffer.alloc(8);
  message.writeBigUInt64BE(BigInt(counter));
  const digest = createHmac("sha1", bytes).update(message).digest();
  const offset = digest[digest.length - 1] & 15;
  return String((digest.readUInt32BE(offset) & 0x7fffffff) % 1000000).padStart(6, "0");
}

// A real sign-in on a real local backend. Run with: npm run test:screens (real-backend.config.ts has the set-up).
needsRealBackend();

test("email sign-in and distinct administrative columns", async ({ page }, testInfo) => {
  await page.goto("/login");
  await expect(page.getByLabel("Demo account", { exact: true })).toHaveCount(0);
  await expect(page.getByLabel("Company email *", { exact: true })).toHaveValue(
    "",
  );
  await page
    .getByLabel("Company email *", { exact: true })
    .fill(state().signIn.email);
  await page.getByLabel("Password *", { exact: true }).fill(state().signIn.password);
  await page.getByRole("button", { name: "Continue with email" }).click();
  // The first sign-in sets up the authenticator.
  await expect(page.getByRole("heading", { name: "Verify your sign-in" })).toBeVisible();
  const code = totp(await page.getByLabel("Manual TOTP setup key", { exact: true }).inputValue());
  for (let i = 0; i < code.length; i++) await page.getByLabel(`Authenticator digit ${i + 1}`, { exact: true }).fill(code[i]);
  await page.getByRole("button", { name: "Verify and continue" }).click();
  await page.getByRole("link", { name: /Continue to (dashboard|workspace)/ }).click();
  await expect(
    page.getByRole("heading", { name: "Platform overview" }),
  ).toBeVisible({ timeout: 30000 });
  await page.goto("/admin/approvals");
  const table = page.getByRole("table").filter({ hasText: "Registration number" }).first();
  for (const name of [
    "Company",
    "Registration number",
    "Contact person",
    "Company email",
  ]) {
    await expect(
      table.getByRole("columnheader", { name, exact: true }),
    ).toBeVisible();
  }
  const { waiting } = state();
  const cells = table.getByRole("row").filter({ hasText: waiting.company }).getByRole("cell");
  for (const [at, text] of [waiting.company, waiting.registration, waiting.contact, waiting.email].entries())
    await expect(cells.nth(at)).toHaveText(text);
  const colors = await page.evaluate(() => {
    const root = getComputedStyle(document.documentElement);
    return ["--navy-deep", "--blue-brand", "--blue-light"].map((name) =>
      root.getPropertyValue(name).trim().toLowerCase(),
    );
  });
  expect(colors).toEqual(["#0b2d55", "#3c92f7", "#ecf5ff"]);
  await page.screenshot({
    path: testInfo.outputPath("approvals-desktop.png"),
    fullPage: true,
  });
  await page.setViewportSize({ width: 375, height: 812 });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBeTruthy();
  await page.screenshot({
    path: testInfo.outputPath("approvals-mobile.png"),
    fullPage: true,
  });
  await page.goto("/login");
  await page.screenshot({
    path: testInfo.outputPath("login-mobile.png"),
    fullPage: true,
  });
});
