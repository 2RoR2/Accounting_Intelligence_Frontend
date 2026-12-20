/**
 * UI-04: the new primitives in a real browser, on a standalone page (ui04-harness.tsx) built with esbuild, with the
 * app's tokens and Tailwind compiled for it. No backend, session or application route; synthetic text only.
 *
 *   npx playwright test -c tests/browser/ui04-primitives.config.ts
 *
 * What it checks: the confirm box answers true or false and is an alert dialog named by its question; dialogs open
 * in 300 ms and close in 200 ms (the motion tokens), and not at all with reduced motion; the shared Modal opens in the
 * top layer, named by its title, and closes only when the page lets it; the approval tick draws once; the working
 * sign loops only while it is shown.
 */
import { test, expect, type Page } from "@playwright/test";
import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { buildSync } from "esbuild";
import postcss from "postcss";
import tailwind from "@tailwindcss/postcss";

const cwd = resolve(process.cwd());
const root = [cwd, resolve(cwd, ".."), resolve(cwd, "../..")].find(
  (dir) => existsSync(join(dir, "package.json")) && existsSync(join(dir, "src")),
) ?? cwd;

declare global {
  interface Window {
    ui04: { answers: boolean[]; closes: number; setBusy: (busy: boolean) => void };
  }
}

let page$: { script: string; css: string } | undefined;
async function assets() {
  if (page$) return page$;
  const script = buildSync({
    absWorkingDir: root.replaceAll("\\", "/"),
    entryPoints: ["./tests/browser/ui04-harness.tsx"],
    bundle: true, write: false, format: "iife", jsx: "automatic",
    define: { "process.env.NODE_ENV": '"development"' },
  }).outputFiles[0].text;
  const input = [
    '@layer properties, theme, base, legacy, components, utilities;',
    '@import "tailwindcss";',
    '@import "./src/styles/tokens.css";',
    '@source "./src/components";',
    '@source "./tests/browser/ui04-harness.tsx";',
  ].join("\n");
  const css = (await postcss([tailwind({ base: root })]).process(input, { from: join(root, "ui04-harness.css") })).css;
  page$ = { script, css };
  return page$;
}

async function open(page: Page) {
  const { script, css } = await assets();
  await page.setContent('<!doctype html><html><head></head><body><div id="root"></div></body></html>');
  await page.addStyleTag({ content: css });
  await page.addScriptTag({ content: script });
  await expect(page.getByRole("button", { name: "Ask" })).toBeVisible();
}

const answers = (page: Page) => page.evaluate(() => window.ui04.answers);

test("the confirm box answers true on its button and false on Cancel and Escape, and gives the focus back", async ({ page }) => {
  await open(page);
  const ask = page.getByRole("button", { name: "Ask" });
  const box = page.getByRole("alertdialog", { name: "Remove the synthetic attachment?" });

  await ask.click();
  await expect(box).toBeVisible();
  await expect(box).toContainText("It will no longer be listed on this record.");
  await expect.poll(() => page.evaluate(() => !!document.activeElement?.closest('[role="alertdialog"]'))).toBe(true);
  await box.getByRole("button", { name: "Remove" }).click();
  await expect(box).toHaveCount(0);
  expect(await answers(page)).toEqual([true]);
  await expect(ask).toBeFocused();

  await ask.click();
  await box.getByRole("button", { name: "Cancel" }).click();
  await expect(box).toHaveCount(0);
  await ask.click();
  await expect(box).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(box).toHaveCount(0);
  expect(await answers(page)).toEqual([true, false, false]);
});

/**
 * Opens the confirm box, then cancels it, and records its transition: while open (the opening values), while it
 * carries data-ending-style (the closing ones), and how long it stayed after Cancel.
 */
async function confirmBoxMotion(page: Page) {
  await page.getByRole("button", { name: "Ask" }).click();
  const box = page.locator('[data-slot="alert-dialog-content"]');
  await expect(box).toBeVisible();
  const opened = await box.evaluate((el) => ({
    duration: getComputedStyle(el).transitionDuration,
    property: getComputedStyle(el).transitionProperty,
  }));
  const closing = await page.evaluate(
    () =>
      new Promise<{ leave?: string; gone: number }>((done) => {
        const seen: { leave?: string; gone: number } = { gone: 0 };
        const started = performance.now();
        const watch = new MutationObserver(() => {
          const el = document.querySelector<HTMLElement>('[data-slot="alert-dialog-content"]');
          if (el?.hasAttribute("data-ending-style") && seen.leave === undefined) seen.leave = getComputedStyle(el).transitionDuration;
          if (!el && !seen.gone) {
            seen.gone = performance.now() - started;
            watch.disconnect();
            done(seen);
          }
        });
        watch.observe(document.body, { subtree: true, childList: true, attributes: true });
        (Array.from(document.querySelectorAll("button")).find((b) => b.textContent === "Cancel") as HTMLButtonElement).click();
      }),
  );
  return { enter: opened.duration, enterProperty: opened.property, ...closing };
}

test("dialogs open in 300 ms and close in 200 ms, with a fade and an 8 px rise", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await open(page);
  const motion = await confirmBoxMotion(page);
  expect(motion.enter).toBe("0.3s");
  expect(motion.enterProperty).toBe("opacity, translate");
  expect(motion.leave).toBe("0.2s");
  // The box waits for its 200 ms closing transition before it goes.
  expect(motion.gone).toBeGreaterThan(150);
});

test("with reduced motion set, nothing moves: the dialogs have no transition", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await open(page);
  const motion = await confirmBoxMotion(page);
  expect(motion.enterProperty).toBe("none");
  await page.getByRole("button", { name: "Approve" }).click();
  const tick = page.locator('[data-slot="approval-tick"] path');
  expect(await tick.evaluate((path) => getComputedStyle(path).transitionProperty)).toBe("none");
  await page.getByRole("button", { name: "Toggle work" }).click();
  const dot = page.locator('[data-slot="working-sign"] [aria-hidden="true"] > span').first();
  expect(await dot.evaluate((el) => getComputedStyle(el).animationName)).toBe("none");
});

test("the shared Modal opens in the top layer, named by its title, and closes only when the page lets it", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await open(page);
  const openModal = page.getByRole("button", { name: "Open modal" });
  const dialog = page.getByRole("dialog", { name: "Synthetic dialog" });

  await openModal.click();
  await expect(dialog).toBeVisible();
  expect(await dialog.evaluate((el) => el.tagName === "DIALOG" && el.matches(":modal"))).toBe(true);
  expect(await dialog.evaluate((el) => getComputedStyle(el).transitionDuration)).toBe("0.3s");
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  expect(await page.evaluate(() => window.ui04.closes)).toBe(1);

  // While the page is busy, Escape and the close button do nothing.
  await openModal.click();
  await expect(dialog).toBeVisible();
  await page.evaluate(() => window.ui04.setBusy(true));
  await expect(dialog.getByRole("button", { name: "Close dialog" })).toBeDisabled();
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  await expect(dialog).toBeVisible();
  expect(await dialog.evaluate((el) => (el as HTMLDialogElement).open)).toBe(true);
  expect(await page.evaluate(() => window.ui04.closes)).toBe(1);
  await page.evaluate(() => window.ui04.setBusy(false));
  await dialog.getByRole("button", { name: "Close dialog" }).click();
  await expect(dialog).toHaveCount(0);
  expect(await page.evaluate(() => window.ui04.closes)).toBe(2);
  // The focus is not handed back to the opener when a Modal closes; it was not on features either (a follow-up).
});

test("the approval tick draws once and the working sign loops only while it is shown", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await open(page);
  await page.getByRole("button", { name: "Approve" }).click();
  const tick = page.locator('[data-slot="approval-tick"]');
  await expect(tick).toHaveText("Approved");
  const path = tick.locator("path");
  expect(await path.evaluate((el) => getComputedStyle(el).transitionDuration)).toBe("0.2s");
  await expect.poll(() => path.evaluate((el) => getComputedStyle(el).strokeDashoffset)).toBe("0px");
  expect(await path.evaluate((el) => getComputedStyle(el).animationIterationCount)).not.toBe("infinite");

  await page.getByRole("button", { name: "Toggle work" }).click();
  const sign = page.getByRole("status");
  await expect(sign).toHaveText("Working: Reading the invoice");
  const dots = sign.locator('[aria-hidden="true"] > span');
  await expect(dots).toHaveCount(3);
  expect(await dots.first().evaluate((el) => getComputedStyle(el).animationIterationCount)).toBe("infinite");
  await page.getByRole("button", { name: "Toggle work" }).click();
  await expect(sign).toHaveCount(0);
});

/** The app's own stylesheets, in the order src/app/layout.tsx imports them: every old rule, !important ones too. */
let appCss: string | undefined;
async function appStylesheets() {
  if (appCss) return appCss;
  const layout = readFileSync(join(root, "src/app/layout.tsx"), "utf8");
  const sheets = [...layout.matchAll(/import "@\/styles\/([\w-]+\.css)";/g)].map((match) => match[1]);
  const input = [
    ...sheets.map((sheet) => `@import "./src/styles/${sheet}";`),
    '@source "./src/components";',
    '@source "./tests/browser/ui04-harness.tsx";',
  ].join("\n");
  appCss = (await postcss([tailwind({ base: root })]).process(input, { from: join(root, "ui04-app.css") })).css;
  return appCss;
}

for (const theme of ["light", "dark"] as const) {
  for (const width of [1440, 375]) {
    test(`with every app stylesheet, the confirm box keeps its token look (${theme}, ${width} px)`, async ({ page }, testInfo) => {
      await page.setViewportSize({ width, height: width === 375 ? 812 : 900 });
      await page.emulateMedia({ reducedMotion: "reduce" });
      const { script } = await assets();
      await page.setContent(`<!doctype html><html data-theme="${theme}" data-shell="${theme}"><head></head><body><div id="root"></div></body></html>`);
      await page.addStyleTag({ content: await appStylesheets() });
      await page.addScriptTag({ content: script });
      await expect(page.getByRole("heading", { name: "Synthetic panel" })).toBeVisible();
      await page.screenshot({ path: testInfo.outputPath(`ui04-panel-${width}-${theme}.png`) });

      await page.getByRole("button", { name: "Ask" }).click();
      const box = page.getByRole("alertdialog", { name: "Remove the synthetic attachment?" });
      await expect(box).toBeVisible();
      // Each value read from the box against the token it should take. An old rule that wins shows up as a mismatch.
      const seen = await box.evaluate((el) => {
        const probe = (property: string, value: string) => {
          const span = document.createElement("span");
          span.style.setProperty(property, value);
          document.body.append(span);
          const resolved = getComputedStyle(span).getPropertyValue(property);
          span.remove();
          return resolved;
        };
        const title = el.querySelector('[data-slot="alert-dialog-title"]')!;
        const action = el.querySelector('[data-slot="alert-dialog-action"]')!;
        const cancel = el.querySelector('[data-slot="alert-dialog-cancel"]')!;
        const footer = el.querySelector('[data-slot="alert-dialog-footer"]')!;
        const style = (node: Element) => getComputedStyle(node);
        return {
          box: [style(el).backgroundColor, probe("background-color", "var(--color-surface-raised)")],
          title: [style(title).color, probe("color", "var(--color-ink)")],
          titleSize: [style(title).fontSize, probe("font-size", "var(--text-md)")],
          action: [style(action).backgroundColor, probe("background-color", "var(--color-danger-bg)")],
          actionText: [style(action).color, probe("color", "var(--color-danger)")],
          cancel: [style(cancel).backgroundColor, probe("background-color", "var(--color-surface)")],
          footer: [style(footer).backgroundColor, probe("background-color", "var(--color-surface-inset)")],
        };
      });
      for (const [part, [actual, token]] of Object.entries(seen)) expect(actual, part).toBe(token);
      await page.screenshot({ path: testInfo.outputPath(`ui04-confirm-${width}-${theme}.png`) });
    });
  }
}
