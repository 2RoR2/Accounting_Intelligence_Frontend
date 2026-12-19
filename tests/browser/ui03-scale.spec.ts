/**
 * UI-03: measurements on UI-01's sixteen reference screens, for the two commits of UI-03 (backend
 * docs/plan/agentic_ui_ux_design.md, table 7.1). Same fake backend and fixed clock as ui-baseline.spec.ts.
 *
 * Per screen, width and theme it writes one JSON file to UI03_OUT (default test-results/ui03-measure/):
 * - `precedence`: every element where a Tailwind utility and an old rule (layer `legacy`, not !important) set the
 *   same property to different values. Before UI-03 the old rule won; inside the layer the utility wins. These are
 *   the only places the layer can change a pixel (plan 6.5: "Any changed pixel should trace to one of the … places
 *   where a page already uses a Tailwind class").
 * - `overflow`: whether the page scrolls sideways, and every element whose text is cut off (overflow hidden or
 *   clip, or an ellipsis) or spills out of its box, by a short path. Compared before and after the snap
 *   (scripts/css-scale.mjs snap): the snap must not add any.
 *
 *   npx playwright test -c tests/browser/ui03-scale.config.ts
 *   UI03_OUT=../before npx playwright test -c tests/browser/ui03-scale.config.ts
 *
 * It asserts only that each screen loads and that the page does not scroll sideways at either width; the
 * comparison of two runs is read from the files.
 */
import { test, expect, type Page } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { answer, USERS, type Role } from "./ui-baseline.fixtures";

type Screen = { name: string; url: string; role: Role | null; heading?: RegExp; scrollTo?: string };

// The sixteen screens of ui-baseline.spec.ts.
const SCREENS: Screen[] = [
  { name: "public-landing", url: "/", role: null, heading: /^Accountants check/ },
  { name: "public-sign-in", url: "/login", role: null },
  { name: "acc-dashboard", url: "/workspace/dashboard", role: "ACCOUNTANT" },
  { name: "acc-documents", url: "/workspace/documents", role: "ACCOUNTANT" },
  { name: "acc-document-review", url: "/workspace/documents/33333333-3333-4333-8333-333333333301", role: "ACCOUNTANT", scrollTo: ".review-toolbar" },
  { name: "acc-ai-inbox", url: "/workspace/ai-inbox", role: "ACCOUNTANT" },
  { name: "acc-quotation-form", url: "/workspace/sales/new?type=quotation", role: "ACCOUNTANT" },
  { name: "acc-reconciliation", url: "/workspace/reconciliation", role: "ACCOUNTANT" },
  { name: "acc-records", url: "/workspace/records", role: "ACCOUNTANT" },
  { name: "acc-insights", url: "/workspace/insights", role: "ACCOUNTANT" },
  { name: "admin-today", url: "/company/today", role: "LOCAL_ADMIN" },
  { name: "admin-approvals", url: "/company/approvals", role: "LOCAL_ADMIN" },
  { name: "admin-users", url: "/company/users", role: "LOCAL_ADMIN" },
  { name: "admin-settings", url: "/company/settings", role: "LOCAL_ADMIN" },
  { name: "super-dashboard", url: "/admin/dashboard", role: "SUPER_ADMIN" },
  { name: "super-companies", url: "/admin/tenants", role: "SUPER_ADMIN" },
];
const SIZES = [
  { name: "1440", width: 1440, height: 1000 },
  { name: "375", width: 375, height: 812 },
];
const THEMES = ["light", "dark"] as const;
const NOW = new Date("2026-12-15T01:30:00Z");
const OUT = process.env.UI03_OUT ?? join("test-results", "ui03-measure");

async function open(page: Page, screen: Screen, theme: (typeof THEMES)[number]) {
  await page.clock.setFixedTime(NOW);
  await page.addInitScript((value) => {
    if (window.top === window) window.localStorage.setItem("accordai-theme", value);
  }, theme);
  await page.route("**/api/**", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname.replace(/\/$/, "");
    if (path === "/api/auth/me") {
      return screen.role ? route.fulfill({ json: USERS[screen.role] }) : route.fulfill({ status: 401, json: { detail: "Not signed in." } });
    }
    let body: unknown = null;
    try {
      body = request.postDataJSON();
    } catch {
      body = request.postData();
    }
    const reply = answer({ method: request.method(), path, query: url.searchParams, body, role: screen.role ?? undefined });
    if (reply && typeof reply === "object" && "__raw" in reply) {
      const raw = (reply as { __raw: { contentType: string; body: string | Buffer } }).__raw;
      return route.fulfill({ contentType: raw.contentType, body: raw.body });
    }
    return route.fulfill({ json: reply ?? (request.method() === "GET" ? [] : {}) });
  });
  await page.goto(screen.url);
  if (screen.heading) await expect(page.getByRole("heading", { level: 1, name: screen.heading })).toBeVisible({ timeout: 60_000 });
  await page.waitForLoadState("networkidle");
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  if (screen.scrollTo) await page.locator(screen.scrollTo).evaluate((element) => element.scrollIntoView({ block: "start" }));
}

/** Runs in the page: see the file's header. */
function measure() {
  const path = (element: Element) => {
    const parts: string[] = [];
    for (let node: Element | null = element; node && node !== document.body && parts.length < 4; node = node.parentElement) {
      const classes = [...node.classList].filter((name) => !/[:[\]/]/.test(name)).slice(0, 2);
      parts.unshift(node.tagName.toLowerCase() + (classes.length ? `.${classes.join(".")}` : ""));
    }
    return parts.join(" > ");
  };

  // Style rules by layer, following @media and @supports that apply now.
  const legacy: CSSStyleRule[] = [];
  const utilities: CSSStyleRule[] = [];
  const walk = (rules: CSSRuleList, layer: string | null) => {
    for (const rule of Array.from(rules)) {
      if (rule instanceof CSSLayerBlockRule) walk(rule.cssRules, rule.name);
      else if (rule instanceof CSSMediaRule) {
        if (window.matchMedia(rule.conditionText).matches) walk(rule.cssRules, layer);
      } else if (rule instanceof CSSSupportsRule) {
        if (CSS.supports(rule.conditionText)) walk(rule.cssRules, layer);
      } else if (rule instanceof CSSStyleRule && rule.style.length > 0) {
        if (layer === "legacy") legacy.push(rule);
        if (layer === "utilities") utilities.push(rule);
      }
    }
  };
  for (const sheet of Array.from(document.styleSheets)) {
    try {
      walk(sheet.cssRules, null);
    } catch {
      // A sheet from another origin: none in this app.
    }
  }
  const byProperty = new Map<string, CSSStyleRule[]>();
  for (const rule of legacy) {
    for (const property of Array.from(rule.style)) {
      if (property.startsWith("--") || rule.style.getPropertyPriority(property) === "important") continue;
      if (!byProperty.has(property)) byProperty.set(property, []);
      byProperty.get(property)!.push(rule);
    }
  }
  const matches = (element: Element, selector: string) => {
    try {
      return element.matches(selector);
    } catch {
      return false;
    }
  };
  const precedence = new Set<string>();
  let styled = 0;
  for (const rule of utilities) {
    let elements: Element[] = [];
    try {
      elements = Array.from(document.querySelectorAll(rule.selectorText));
    } catch {
      continue;
    }
    styled += elements.length;
    for (const element of elements) {
      for (const property of Array.from(rule.style)) {
        if (property.startsWith("--")) continue;
        for (const old of byProperty.get(property) ?? []) {
          if (!matches(element, old.selectorText)) continue;
          if (old.style.getPropertyValue(property).trim() === rule.style.getPropertyValue(property).trim()) continue;
          precedence.add(`${path(element)} | ${property} | utility ${rule.selectorText} = ${rule.style.getPropertyValue(property).trim()} | old ${old.selectorText.slice(0, 120)} = ${old.style.getPropertyValue(property).trim()}`);
        }
      }
    }
  }

  const root = document.scrollingElement ?? document.documentElement;
  const clipped = new Set<string>();
  const spills = new Set<string>();
  for (const element of Array.from(document.querySelectorAll("body *"))) {
    if (!(element instanceof HTMLElement) || !element.offsetParent || element.closest("svg, canvas, iframe")) continue;
    const text = Array.from(element.childNodes).some((node) => node.nodeType === Node.TEXT_NODE && node.textContent!.trim());
    if (!text) continue;
    const style = getComputedStyle(element);
    const wide = element.scrollWidth > element.clientWidth + 1;
    const tall = element.scrollHeight > element.clientHeight + 1;
    if (!wide && !tall) continue;
    const hidden = /hidden|clip/.test(style.overflowX + style.overflowY) || style.textOverflow === "ellipsis";
    const scrolls = /auto|scroll/.test(style.overflowX + style.overflowY);
    if (scrolls) continue;
    (hidden ? clipped : spills).add(`${path(element)}${wide ? " [wide]" : ""}${tall ? " [tall]" : ""}`);
  }
  return {
    // How much the comparison saw: style rules in each layer, and elements a utility applies to.
    seen: { legacyRules: legacy.length, utilityRules: utilities.length, elementsWithUtilities: styled },
    precedence: [...precedence].sort(),
    overflow: {
      pageScrollsSideways: root.scrollWidth > window.innerWidth + 1,
      pageWidth: root.scrollWidth,
      clipped: [...clipped].sort(),
      spills: [...spills].sort(),
    },
  };
}

test.skip(!process.env.UI03_CONFIG, "Runs under tests/browser/ui03-scale.config.ts only.");

for (const screen of SCREENS) {
  for (const theme of THEMES) {
    for (const size of SIZES) {
      test(`${screen.name} ${size.name} ${theme}`, async ({ page }) => {
        await page.setViewportSize({ width: size.width, height: size.height });
        await open(page, screen, theme);
        const result = await page.evaluate(measure);
        mkdirSync(OUT, { recursive: true });
        writeFileSync(join(OUT, `${screen.name}-${size.name}-${theme}.json`), JSON.stringify(result, null, 2));
        expect.soft(result.overflow.pageScrollsSideways, `${screen.name} scrolls sideways at ${size.name}`).toBe(false);
      });
    }
  }
}
