/**
 * FE-12: the speed budget. Six screens of UI-01's sixteen, each measured against two budgets.
 *
 *   Page:   largest contentful paint <= 2.5 s, layout shift <= 0.1, an interaction answered within 200 ms.
 *   Action: a click acknowledged within 0.1 s, a result or a loading sign within 1 s, and a progress sign still on
 *           screen when a slow server has kept the person waiting more than 10 s.
 *
 * Every figure is the median of RUNS cold page loads. The backend is the UI-01 fake (ui-baseline.fixtures.ts), which
 * answers after API_DELAY_MS: synthetic data only. A figure is a gate only for the screens in GATES; the others are
 * measured and printed. docs/SPEED_BUDGET.md records the figures and the settings. Config: speed.config.ts.
 */
import { test, expect, type Browser, type Locator, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { answer, USERS, type Role } from "./ui-baseline.fixtures";

// ---------------------------------------------------------------- settings (also written in docs/SPEED_BUDGET.md)
const RUNS = 5;
const VIEWPORT = { width: 1440, height: 1000 };
const CPU_SLOWDOWN = 2;
const NETWORK = { offline: false, latency: 40, downloadThroughput: 10_000_000 / 8, uploadThroughput: 5_000_000 / 8 };
const API_DELAY_MS = 200;
const SLOW_SERVER_MS = 11_000;
const NOW = new Date("2026-12-15T01:30:00Z").getTime();

const BUDGETS = { lcp: 2500, cls: 0.1, interaction: 200, ack: 100, answer: 1000 } as const;
type Metric = keyof typeof BUDGETS | "progress";

// ---------------------------------------------------------------- gates
/**
 * The screen and budget pairs that fail the test. The rule (docs/SPEED_BUDGET.md): the worst of four whole runs'
 * medians on the day is at or under 75% of the budget, so a slower CI machine does not fail it by chance. No screen
 * earned a gate for largest paint or for the 0.1 s acknowledgement; admin-approvals shows no progress sign.
 */
const GATES: Record<string, Metric[]> = {
  "public-landing": ["cls", "answer"],
  "public-sign-in": ["cls", "interaction", "answer", "progress"],
  "acc-dashboard": ["cls", "interaction", "answer", "progress"],
  "acc-document-review": ["cls", "answer", "progress"],
  "acc-reconciliation": ["cls", "interaction", "answer", "progress"],
  "admin-approvals": ["cls", "interaction", "answer"],
};

// ---------------------------------------------------------------- the six screens
/** A thing to wait for: a visible element (with this text), a path the app has moved to, or both. */
type Sign = { css?: string; text?: string; path?: string };
type Action = {
  what: string;
  /** Runs before the clock starts. */
  prepare?: (page: Page) => Promise<void>;
  target: (page: Page) => Locator;
  /** Any of these shows the click was taken. */
  ack: Sign[];
  /** Any of these is a result, a skeleton or a busy sign. */
  answer: Sign[];
  /** Server requests held for SLOW_SERVER_MS in the slow run; leave out when the action asks the server nothing. */
  slow?: RegExp;
};
type Screen = {
  name: string;
  url: string;
  role: Role | null;
  ready: Sign;
  interaction: { what: string; target: (page: Page) => Locator };
  action: Action;
};

const REVIEW_URL = "/workspace/documents/33333333-3333-4333-8333-333333333301";
const PASSWORD_FOR_THE_FAKE = "not-a-real-password";

const SCREENS: Screen[] = [
  {
    name: "public-landing",
    url: "/",
    role: null,
    ready: { css: "h1", text: "^Accountants check" },
    interaction: { what: "next screenshot in the carousel", target: (page) => page.getByRole("button", { name: "Next screen" }) },
    action: {
      what: "open sign-in from the header",
      target: (page) => page.getByRole("link", { name: /log in/i }).first(),
      ack: [{ path: "^/login" }],
      answer: [{ css: "h2, h1", text: "Company credentials" }, { css: ".loading-state" }],
    },
  },
  {
    name: "public-sign-in",
    url: "/login",
    role: null,
    ready: { css: "h1, h2", text: "Company credentials" },
    interaction: { what: "show the password", target: (page) => page.getByRole("button", { name: "Show password" }) },
    action: {
      what: "submit the sign-in form",
      prepare: async (page) => {
        await page.getByLabel(/company email/i).fill("aina@synthetic-trading.example.test");
        await page.locator('input[autocomplete="current-password"], input[type="password"], input[type="text"][name*="password" i]').first().fill(PASSWORD_FOR_THE_FAKE);
      },
      target: (page) => page.getByRole("button", { name: /continue with email/i }),
      ack: [{ css: "button", text: "Please wait" }, { path: "^/welcome" }],
      answer: [{ css: "button", text: "Please wait" }, { path: "^/welcome" }],
      slow: /^POST \/api\/auth\/login$/,
    },
  },
  {
    name: "acc-dashboard",
    url: "/workspace/dashboard",
    role: "ACCOUNTANT",
    ready: { css: "body", text: "documents to check" },
    interaction: { what: "change the theme", target: (page) => page.locator("button.theme-toggle").first() },
    action: {
      what: "open the documents to check",
      target: (page) => page.getByRole("link", { name: /documents to check/i }).first(),
      ack: [{ path: "^/workspace/documents" }, { css: ".loading-state" }],
      // The dashboard names this bill too, so the text counts only once the app has moved to the documents list.
      answer: [{ css: ".loading-state" }, { path: "^/workspace/documents", css: "main", text: "ES-INV-26-1187" }],
      slow: /^GET \/api\/(documents|review\/lanes)$/,
    },
  },
  {
    name: "acc-document-review",
    url: REVIEW_URL,
    role: "ACCOUNTANT",
    ready: { css: "button", text: "^Save field$" },
    interaction: { what: "open the Checks tab", target: (page) => page.getByRole("tab", { name: /^Checks/ }) },
    action: {
      what: "save a corrected field",
      prepare: async (page) => {
        await page.getByRole("tab", { name: "Review", exact: true }).click();
        // By label: the box shows "15 Dec 2026" until it has focus.
        await page.getByRole("textbox", { name: "Due date", exact: true }).fill("2026-12-16");
      },
      target: (page) => page.getByRole("button", { name: "Save Due date" }),
      ack: [{ css: "button", text: "^Saving" }, { css: 'button[aria-label="Save Due date"]:disabled' }],
      // A greyed-out button alone is neither a result nor a loading sign.
      answer: [{ css: "button", text: "^Saving" }, { css: "body", text: "Correction saved with a new revision" }],
      slow: /^PATCH \/api\/documents\/[^/]+\/extraction\/[^/]+$/,
    },
  },
  {
    name: "acc-reconciliation",
    url: "/workspace/reconciliation",
    role: "ACCOUNTANT",
    ready: { css: ".bank-transaction-row" },
    interaction: { what: "filter to Money In", target: (page) => page.locator(".bank-transaction-filters button", { hasText: "Money In" }) },
    action: {
      what: "open a bank line for review",
      prepare: async (page) => {
        await page.locator(".bank-transaction-row").first().click();
      },
      target: (page) => page.getByRole("button", { name: "Open review" }),
      ack: [{ css: "button", text: "^Opening review" }],
      answer: [{ css: "button", text: "^Opening review" }],
      slow: /^GET \/api\/bank\/transactions\/[^/]+$/,
    },
  },
  {
    name: "admin-approvals",
    url: "/company/approvals",
    role: "LOCAL_ADMIN",
    // UI-10: "Approve selected" shows only once a row is ticked, so the loaded queue is known by its usable Select all.
    ready: { css: "input[aria-label^=\"Select all\"]:not([disabled])" },
    interaction: { what: "tick Select all", target: (page) => page.getByRole("checkbox", { name: /select all/i }) },
    action: {
      what: "approve one document",
      target: (page) => page.getByRole("button", { name: "Approve", exact: true }).first(),
      ack: [{ css: "button.primary.small:disabled" }],
      answer: [{ css: "body", text: "Document approved" }, { css: ".loading-state" }],
      slow: /^POST \/api\/documents\/[^/]+\/review\/decision$/,
    },
  },
];

// ---------------------------------------------------------------- the browser side of the measurement
type Watched = Record<string, Sign[]>;
type SpeedWindow = Window & {
  __speed: { lcp: number; lcpElement: string; shifts: { at: number; value: number }[]; events: number[]; times: Record<string, number> };
};

/** Runs in the page before the app: collects the page figures, and moves the calendar to the fixtures' date. */
function collect(now: number) {
  const RealDate = Date;
  const offset = now - RealDate.now();
  // Only the calendar moves; time keeps flowing and performance.now() is untouched.
  class ShiftedDate extends RealDate {
    constructor(...args: unknown[]) {
      if (args.length) super(...(args as [string]));
      else super(RealDate.now() + offset);
    }
    static now() {
      return RealDate.now() + offset;
    }
  }
  window.Date = ShiftedDate as DateConstructor;

  const state: SpeedWindow["__speed"] = { lcp: 0, lcpElement: "", shifts: [], events: [], times: {} };
  (window as unknown as SpeedWindow).__speed = state;
  new PerformanceObserver((list) => {
    for (const entry of list.getEntries() as (PerformanceEntry & { element?: Element | null })[]) {
      state.lcp = entry.startTime;
      const element = entry.element;
      state.lcpElement = element ? `${element.tagName.toLowerCase()}.${String(element.getAttribute("class") ?? "").split(" ")[0]}` : "";
    }
  }).observe({ type: "largest-contentful-paint", buffered: true });
  new PerformanceObserver((list) => {
    for (const entry of list.getEntries() as (PerformanceEntry & { value: number; hadRecentInput: boolean })[]) {
      if (!entry.hadRecentInput) state.shifts.push({ at: entry.startTime, value: entry.value });
    }
  }).observe({ type: "layout-shift", buffered: true });
  new PerformanceObserver((list) => {
    for (const entry of list.getEntries() as (PerformanceEntry & { interactionId?: number })[]) {
      if (entry.interactionId) state.events.push(entry.duration);
    }
  }).observe({ type: "event", durationThreshold: 16 } as PerformanceObserverInit);
}

/** Cumulative layout shift: the largest burst (gaps under 1 s, at most 5 s long). */
function largestBurst(shifts: { at: number; value: number }[]) {
  let worst = 0, sum = 0, start = 0, last = 0;
  for (const shift of shifts) {
    if (shift.at - last > 1000 || shift.at - start > 5000) { sum = 0; start = shift.at; }
    sum += shift.value;
    last = shift.at;
    worst = Math.max(worst, sum);
  }
  return worst;
}

/** Starts a stopwatch at the next click and records when each watched sign is first on the page. */
function arm(page: Page, watched: Watched) {
  return page.evaluate((signs: Watched) => {
    const state = (window as unknown as SpeedWindow).__speed;
    state.times = {};
    const shown = (sign: Sign) => {
      if (sign.path && !new RegExp(sign.path).test(location.pathname)) return false;
      if (sign.path && !sign.css) return true;
      const text = sign.text ? new RegExp(sign.text) : null;
      return [...document.querySelectorAll(sign.css ?? "body")].some(
        (element) => element.getClientRects().length > 0 && (!text || text.test((element.textContent ?? "").trim())),
      );
    };
    window.addEventListener("click", (event) => {
      const tick = () => {
        for (const [name, list] of Object.entries(signs)) {
          // The timeout runs after the frame is painted.
          if (!(name in state.times) && list.some(shown)) {
            state.times[name] = -1;
            setTimeout(() => { state.times[name] = performance.now() - event.timeStamp; }, 0);
          }
        }
        if (Object.keys(state.times).length < Object.keys(signs).length) requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    }, { capture: true, once: true });
  }, watched);
}

async function waitForSign(page: Page, sign: Sign) {
  if (sign.path && !sign.css) return page.waitForURL((url) => new RegExp(sign.path!).test(url.pathname));
  await page.locator(sign.css ?? "body", sign.text ? { hasText: new RegExp(sign.text) } : {}).first().waitFor({ state: "visible", timeout: 60_000 });
}

/** What on the page says "still working" right now. */
function progressSigns(page: Page) {
  return page.evaluate(() => {
    const visible = (element: Element) => element.getClientRects().length > 0;
    const found: string[] = [];
    if ([...document.querySelectorAll('[aria-busy="true"], [role="progressbar"], progress, .loading-state')].some(visible)) found.push("busy region");
    for (const button of document.querySelectorAll("button")) {
      const text = (button.textContent ?? "").trim();
      // "Saving…", "Please wait…": a verb in progress. "Set aside…" only says that a dialog follows.
      if (visible(button) && /(ing\b.*|^Please wait)(…|\.\.\.)$/.test(text)) found.push(`button "${text}"`);
    }
    return found;
  });
}

// ---------------------------------------------------------------- one cold visit
const deployed = Boolean(process.env.SPEED_BASE_URL);

async function visit(browser: Browser, baseURL: string, screen: Screen) {
  const context = await browser.newContext({ baseURL, viewport: VIEWPORT, colorScheme: "light" });
  const page = await context.newPage();
  const hold: { pattern: RegExp | null } = { pattern: null };
  let signedIn: Role | null = screen.role;
  await page.addInitScript(collect, deployed ? Date.now() : NOW);
  const cdp = await context.newCDPSession(page);
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: CPU_SLOWDOWN });
  if (!deployed) {
    await cdp.send("Network.enable");
    await cdp.send("Network.emulateNetworkConditions", NETWORK);
    await page.route("**/api/**", async (route) => {
      const request = route.request();
      const url = new URL(request.url());
      const path = url.pathname.replace(/\/$/, "");
      const held = hold.pattern?.test(`${request.method()} ${path}`);
      await new Promise((resolve) => setTimeout(resolve, held ? SLOW_SERVER_MS : API_DELAY_MS));
      try {
        if (path === "/api/auth/me") {
          return await (signedIn ? route.fulfill({ json: USERS[signedIn] }) : route.fulfill({ status: 401, json: { detail: "Not signed in." } }));
        }
        if (path === "/api/auth/login") {
          signedIn = "ACCOUNTANT";
          return await route.fulfill({ json: { mfaRequired: false, user: USERS.ACCOUNTANT } });
        }
        // The UI-01 fake only reads; the two writes these actions make need the reply the screen checks for.
        const decision = /^\/api\/documents\/([^/]+)\/review\/decision$/.exec(path);
        if (decision) {
          return await route.fulfill({ json: { documentId: decision[1], decision: "approved", reviewedBy: "22222222-2222-4222-8222-222222222202", status: "VALIDATED" } });
        }
        let body: unknown = null;
        try { body = request.postDataJSON(); } catch { body = request.postData(); }
        const reply = answer({ method: request.method(), path, query: url.searchParams, body, role: signedIn ?? undefined });
        if (reply && typeof reply === "object" && "__raw" in reply) {
          const raw = (reply as { __raw: { contentType: string; body: string | Buffer } }).__raw;
          return await route.fulfill({ contentType: raw.contentType, body: raw.body });
        }
        return await route.fulfill({ json: reply ?? (request.method() === "GET" ? [] : {}) });
      } catch {
        // The context closed while a held reply was waiting.
      }
    });
  }
  await page.goto(screen.url);
  await waitForSign(page, screen.ready);
  await page.waitForLoadState("networkidle");
  await page.waitForTimeout(1000); // late paints and shifts
  return { context, page, hold };
}

type Figures = { lcp: number; cls: number; interaction: number; ack?: number; answer?: number };

async function measure(browser: Browser, baseURL: string, screen: Screen) {
  const { context, page } = await visit(browser, baseURL, screen);
  const load = await page.evaluate(() => {
    const state = (window as unknown as SpeedWindow).__speed;
    return { lcp: state.lcp, lcpElement: state.lcpElement, shifts: state.shifts };
  });
  const figures: Figures = { lcp: load.lcp, cls: largestBurst(load.shifts), interaction: 0 };

  const control = screen.interaction.target(page);
  await control.scrollIntoViewIfNeeded();
  await page.evaluate(() => { (window as unknown as SpeedWindow).__speed.events = []; });
  await control.click();
  await page.waitForTimeout(500);
  // The browser reports nothing under 16 ms, so 16 stands for "16 or less".
  figures.interaction = await page.evaluate(() => Math.max(16, ...(window as unknown as SpeedWindow).__speed.events));

  // On the deployed site only the landing page's link is followed: it reads a public page and sends nothing.
  if (!deployed || screen.name === "public-landing") {
    const { action } = screen;
    await action.prepare?.(page);
    await action.target(page).scrollIntoViewIfNeeded();
    await arm(page, { ack: action.ack, answer: action.answer });
    await action.target(page).click();
    await page.waitForFunction(() => {
      const { times } = (window as unknown as SpeedWindow).__speed;
      return times.ack > 0 && times.answer > 0;
    }, undefined, { timeout: 30_000 });
    const times = await page.evaluate(() => (window as unknown as SpeedWindow).__speed.times);
    figures.ack = times.ack;
    figures.answer = times.answer;
  }
  await context.close();
  return { figures, lcpElement: load.lcpElement };
}

/** One visit where the server takes SLOW_SERVER_MS over the action: is anything still saying "working" at 10 s? */
async function slowServer(browser: Browser, baseURL: string, screen: Screen) {
  const { context, page, hold } = await visit(browser, baseURL, screen);
  const { action } = screen;
  await action.prepare?.(page);
  hold.pattern = action.slow!;
  await action.target(page).scrollIntoViewIfNeeded();
  await action.target(page).click();
  await page.waitForTimeout(1000);
  const atOneSecond = await progressSigns(page);
  await page.waitForTimeout(9200);
  const atTenSeconds = await progressSigns(page);
  await context.close();
  return { atOneSecond, atTenSeconds };
}

const median = (values: number[]) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];

// ---------------------------------------------------------------- the tests
test.skip(!process.env.SPEED_CONFIG, "Run with npm run test:speed (tests/browser/speed.config.ts).");

for (const screen of SCREENS) {
  test(screen.name, async ({ browser, baseURL }, testInfo) => {
    test.skip(deployed && screen.role !== null, "Signed-in screens are not measured on the deployed site.");
    const visits = [];
    for (let run = 0; run < RUNS; run += 1) visits.push(await measure(browser, baseURL!, screen));
    const slow = !deployed && screen.action.slow ? await slowServer(browser, baseURL!, screen) : null;

    const summary: Record<string, { median: number; min: number; max: number }> = {};
    for (const metric of ["lcp", "cls", "interaction", "ack", "answer"] as const) {
      const values = visits.map((one) => one.figures[metric]).filter((value): value is number => value !== undefined);
      if (!values.length) continue;
      const round = (value: number) => Math.round(value * (metric === "cls" ? 1000 : 1)) / (metric === "cls" ? 1000 : 1);
      summary[metric] = { median: round(median(values)), min: round(Math.min(...values)), max: round(Math.max(...values)) };
    }
    let build = "deployed";
    if (!deployed) build = readFileSync(".next/BUILD_ID", "utf8").trim();
    const report = { screen: screen.name, build, interaction: screen.interaction.what, action: screen.action.what, lcpElement: visits[0].lcpElement, summary, slow };
    console.log(`SPEED ${JSON.stringify(report)}`);
    await testInfo.attach("speed.json", { contentType: "application/json", body: JSON.stringify(report, null, 2) });

    if (deployed) return; // never a gate: the figures depend on the network and on whether the server was asleep
    for (const metric of GATES[screen.name] ?? []) {
      if (metric === "progress") {
        expect.soft(slow!.atTenSeconds, `${screen.name}: no progress sign 10 s into "${screen.action.what}"`).not.toEqual([]);
      } else {
        expect.soft(summary[metric].median, `${screen.name}: ${metric} over budget (${BUDGETS[metric]}), runs ${summary[metric].min} to ${summary[metric].max}`)
          .toBeLessThanOrEqual(BUDGETS[metric]);
      }
    }
  });
}
