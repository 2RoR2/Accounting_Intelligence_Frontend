/**
 * FIX-02 measure: the Permissions-Policy header lets the site's own pages use the camera and nothing else; the
 * camera opens on the upload page; choosing a file from the device still works; the helpline offers a support
 * address and never says a request was received, because nothing is sent.
 *
 * The backend is the UI-01 fake (ui-baseline.fixtures.ts), answered inside the page: synthetic data only, no backend
 * or database. Chrome gets a fake camera (--use-fake-device-for-media-stream) and grants it without a prompt
 * (--use-fake-ui-for-media-stream), so what decides whether the camera opens is the header alone.
 *
 *   npx playwright test -c tests/browser/camera-helpline.config.ts
 */
import { test, expect, type Page } from "@playwright/test";
import { answer, USERS } from "./ui-baseline.fixtures";

const SUPPORT = "help@accordai.example.test"; // set as NEXT_PUBLIC_SUPPORT_EMAIL in camera-helpline.config.ts
// The default config (npm run test:browser) has neither the fake camera nor the support address.
test.skip(process.env.FIX02_CONFIG !== "1", "run with -c tests/browser/camera-helpline.config.ts");

const IGNORABLE = [/Download the React DevTools/i, /favicon\.ico/i, /\[Fast Refresh\]/i, /\[HMR\]/i];

/** Signs the page in as the sample accountant and answers every /api call from the fake. Returns what was sent. */
async function fakeBackend(page: Page) {
  const sent: string[] = [];
  const problems: string[] = [];
  page.on("pageerror", (error) => problems.push(`pageerror: ${error.message}`));
  page.on("console", (message) => {
    if (message.type() === "error" && !IGNORABLE.some((pattern) => pattern.test(message.text()))) problems.push(message.text());
  });
  page.on("request", (request) => {
    if (request.method() !== "GET") sent.push(`${request.method()} ${new URL(request.url()).pathname}`);
  });
  await page.route("**/api/**", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname.replace(/\/$/, "");
    if (path === "/api/auth/me") return route.fulfill({ json: USERS.ACCOUNTANT });
    const reply = answer({ method: request.method(), path, query: url.searchParams, body: null, role: "ACCOUNTANT" });
    if (reply && typeof reply === "object" && "__raw" in reply) {
      const raw = (reply as { __raw: { contentType: string; body: string | Buffer } }).__raw;
      return route.fulfill({ contentType: raw.contentType, body: raw.body });
    }
    return route.fulfill({ json: reply ?? (request.method() === "GET" ? [] : {}) });
  });
  return { sent, problems };
}

test("the header allows the camera for the site's own pages and for nothing else", async ({ page, request }) => {
  for (const path of ["/", "/help", "/workspace/upload"]) {
    const response = await request.get(path, { maxRedirects: 0 });
    expect(response.headers()["permissions-policy"], path).toBe("camera=(self), microphone=(), geolocation=()");
  }
  await page.goto("/help");
  const policy = await page.evaluate(() => {
    const featurePolicy = (document as Document & {
      featurePolicy?: { allowsFeature: (feature: string, origin?: string) => boolean };
    }).featurePolicy;
    return featurePolicy && {
      self: featurePolicy.allowsFeature("camera"),
      other: featurePolicy.allowsFeature("camera", "https://other.example.test"),
      microphone: featurePolicy.allowsFeature("microphone"),
    };
  });
  expect(policy).toEqual({ self: true, other: false, microphone: false });
});

test("the camera opens on the upload page, and a file from the device can still be chosen", async ({ page }) => {
  const { problems } = await fakeBackend(page);
  await page.goto("/workspace/upload?source=camera");
  const video = page.locator(".upload-layout video");
  await expect(video).toBeVisible({ timeout: 60_000 });
  await expect.poll(() => video.evaluate((element: HTMLVideoElement) => element.videoWidth), { timeout: 30_000 }).toBeGreaterThan(0);
  await expect(page.getByText("The camera could not be opened")).toHaveCount(0);

  // The gallery: "Choose files" opens the file chooser (a phone's photo picker) and takes a picture as before.
  await page.goto("/workspace/upload");
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Choose files" }).click();
  await (await chooser).setFiles({
    name: "synthetic-receipt.png",
    mimeType: "image/png",
    // A 1 x 1 white PNG.
    buffer: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=", "base64"),
  });
  await expect(page.getByRole("list", { name: "Files in this upload" }).getByText("synthetic-receipt.png")).toBeVisible();
  expect(problems).toEqual([]);
});

test("the helpline offers the support address and never reports a request it did not send", async ({ page }) => {
  const { sent } = await fakeBackend(page);
  await page.goto("/help");
  await page.getByRole("tab", { name: "Helpline" }).click();
  const panel = page.getByRole("tabpanel");
  await expect(panel.getByText(SUPPORT)).toBeVisible();
  await expect(panel.getByRole("link", { name: /Email support/ })).toHaveAttribute("href", `mailto:${SUPPORT}?subject=AccordAI%20helpline`);
  // No form to fill in, so nothing that pretends to send.
  await expect(panel.locator("form, input, textarea, select, button[type=submit]")).toHaveCount(0);
  await expect(page.getByText(/request received|has been recorded/i)).toHaveCount(0);
  expect(sent).toEqual([]);
});
