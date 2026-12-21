/**
 * FE-01: the agent console (Activity, Shadow report, Tier map). These tests cover the service (only reads, and the
 * shapes AG-04 and AG-12 send), the plain words for the policy engine's reason codes, the page's place in the
 * routes and the menu for each role, and the rule that nothing here approves or rejects a proposal.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import {
  getAgentAction, getAgentActions, getShadowReport, isShadowRecord, normaliseShadowReport,
} from "../src/lib/api/agents.service";
import {
  TIER_MAP, eventText, laneName, outcomeText, proposerName, rateText, reasonText, statusText, tierLabel,
} from "../src/features/common/agents/agent-words";
import { jobNavigation, navHref, navLeaves, navTopLevel } from "../src/components/common/layout/navigation";
import { isAllowedWorkspaceRoute } from "../src/lib/constants/routes";

type Call = { url: string; method: string };
async function withFetch<T>(body: unknown, run: (calls: Call[]) => Promise<T>, status = 200): Promise<T> {
  const previous = globalThis.fetch;
  const calls: Call[] = [];
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    calls.push({ url: String(input), method: init?.method ?? "GET" });
    return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
  }) as typeof fetch;
  try {
    return await run(calls);
  } finally {
    globalThis.fetch = previous;
  }
}

test("the proposals list asks for the newest 200, filtered by status when one is picked, with GET only", async () => {
  await withFetch({ items: [{ id: "a1", mode: "shadow", status: "pending", reasons: ["no_lane"], proposedBy: { agentKey: "bills" } }] }, async (calls) => {
    const items = await getAgentActions();
    assert.equal(items.length, 1);
    assert.match(calls[0].url, /\/api\/agents\/actions\?limit=200$/);
    await getAgentActions({ status: "executed", limit: 5000 });
    assert.match(calls[1].url, /\/api\/agents\/actions\?limit=200&status=executed$/);
    assert.deepEqual(calls.map(({ method }) => method), ["GET", "GET"]);
  });
});

test("a missing list, reasons or proposer becomes empty rather than breaking the page", async () => {
  await withFetch({}, async () => assert.deepEqual(await getAgentActions(), []));
  await withFetch({ items: [{ id: "a2", mode: "live", status: "pending" }] }, async () => {
    const [item] = await getAgentActions();
    assert.deepEqual(item.reasons, []);
    assert.equal(proposerName(item.proposedBy), "Unknown");
  });
  await withFetch({ id: "a/3", mode: "live", status: "executed" }, async (calls) => {
    const detail = await getAgentAction("a/3");
    assert.deepEqual(detail.events, []);
    assert.match(calls[0].url, /\/api\/agents\/actions\/a%2F3$/);
  });
});

test("the shadow report keeps live and replay apart, and only live evidence ever gates a lane", async () => {
  const report = normaliseShadowReport({ live: { lanes: [{ lane: "bill.prepare", meetsThreshold: false }] }, replay: { gating: true } });
  assert.equal(report.live.gating, true);
  assert.equal(report.replay.gating, false, "replay never gates, even if a response says so");
  assert.equal(report.live.lanes.length, 1);
  assert.deepEqual(report.replay.lanes, []);
  assert.equal(report.threshold.minDecided, 50);
  assert.equal(report.threshold.agreement, "0.95");
  assert.equal(report.companyEvidence, "live");
  assert.deepEqual(normaliseShadowReport(null).levels, []);
  await withFetch({ companyEvidence: "replay", notice: "Replay evidence ..." }, async (calls) => {
    const fetched = await getShadowReport();
    assert.equal(fetched.companyEvidence, "replay");
    assert.match(calls[0].url, /\/api\/agents\/shadow\/report$/);
  });
});

test("a refusal (a Super Admin, 403 SUPER_ADMIN_NOT_ALLOWED) reaches the page as an error with the backend's words", async () => {
  await withFetch({ detail: { code: "SUPER_ADMIN_NOT_ALLOWED", message: "The shadow report is open to the company's own users only." } }, async () => {
    await assert.rejects(getShadowReport(), (error: Error & { status?: number; details?: { code?: string } }) =>
      error.status === 403 && error.details?.code === "SUPER_ADMIN_NOT_ALLOWED" && /company's own users/.test(error.message));
  }, 403);
});

test("reason codes become plain words by rule; an unknown code is still shown", () => {
  assert.equal(reasonText("no_lane"), "No lane covers this action, so a person decides");
  assert.equal(reasonText("stop:company"), "The company's stop switch is on, so nothing runs automatically");
  assert.equal(reasonText("passed:lane_on"), "Met: the lane is switched on");
  assert.equal(reasonText("failed:under_limit:over"), "Not met: under the amount limit (Over)");
  assert.equal(reasonText("lane:bank.match.reference"), "Nearest lane: Bank match by reference");
  assert.equal(reasonText("shadow:bill.prepare"), "Prepare clean bills is in shadow: recorded, not run");
  assert.equal(reasonText("ceiling:two_people"), "Above the amount that needs two people");
  assert.equal(reasonText("something_new"), "Something new");
  assert.equal(laneName("lane.unknown"), "lane.unknown");
  assert.equal(tierLabel("tier3"), "Tier 3: a person approves");
  assert.equal(tierLabel(null), "—");
});

test("a shadow record reads as a record, never as waiting for a person", () => {
  assert.equal(statusText({ mode: "shadow", status: "pending" }), "Shadow record");
  assert.equal(statusText({ mode: "live", status: "pending" }), "Waiting for a person");
  assert.equal(statusText({ mode: "live", status: "executed" }), "Done");
  assert.equal(isShadowRecord({ mode: "shadow" }), true);
  assert.equal(isShadowRecord({ mode: "live" }), false);
  assert.equal(eventText("outcome_recorded"), "Outcome recorded");
  assert.equal(outcomeText({ counted: true, agreed: true }), "A person did what the agent proposed");
  assert.equal(outcomeText({ counted: true, agreed: false }), "A person decided differently");
  assert.equal(outcomeText({ counted: false, notCounted: "not_a_person" }), "Not counted: an agent decided, not a person");
});

test("rates show as a percentage with one decimal place, and nothing decided shows a dash", () => {
  assert.equal(rateText("0.9612"), "96.1%");
  assert.equal(rateText("1.0000"), "100.0%");
  assert.equal(rateText("0"), "0.0%");
  assert.equal(rateText(null), "—");
  assert.equal(rateText("not a number"), "—");
});

test("the tier map is plan 5.8 read-only: 31 steps in seven workflows", () => {
  assert.equal(TIER_MAP.length, 31);
  assert.deepEqual([...new Set(TIER_MAP.map(({ workflow }) => workflow))],
    ["Supplier invoices", "Receipts", "Bank reconciliation", "Month-end close", "Collections", "Anomaly and fraud", "Ask"]);
  assert.ok(TIER_MAP.some(({ step, target }) => step === "Pay" && target === "Person, always"));
});

const sourceFiles = (dir: string): string[] => readdirSync(dir, { withFileTypes: true })
  .flatMap((entry) => entry.isDirectory() ? sourceFiles(join(dir, entry.name)) : [join(dir, entry.name)]);

test("nothing in the agent console can approve or reject: no write call, no decide route", () => {
  const files = [join(process.cwd(), "src", "lib", "api", "agents.service.ts"),
    ...sourceFiles(join(process.cwd(), "src", "features", "common", "agents"))];
  for (const file of files) {
    const source = readFileSync(file, "utf8").replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, "");
    assert.doesNotMatch(source, /\/(approve|reject)\b/, `${file} names a decide route`);
    assert.doesNotMatch(source, /\b(post|put|patch|del|api|fetch)\s*[<(]/, `${file} makes a write call`);
    assert.doesNotMatch(source, /method:\s*["'](POST|PUT|PATCH|DELETE)/i, `${file} sets a write method`);
  }
  assert.match(readFileSync(join(process.cwd(), "src", "lib", "api", "agents.service.ts"), "utf8"), /^import \{ get \} from "\.\/client";/m);
});

test("the page is open to the local admin and the accountant in their own area, and never to a Super Admin", () => {
  assert.equal(isAllowedWorkspaceRoute(["company", "agents"], "LOCAL_ADMIN"), true);
  assert.equal(isAllowedWorkspaceRoute(["workspace", "agents"], "ACCOUNTANT"), true);
  assert.equal(isAllowedWorkspaceRoute(["admin", "agents"], "SUPER_ADMIN"), false);
  assert.equal(isAllowedWorkspaceRoute(["company", "agents"], "SUPER_ADMIN"), false);
  assert.equal(isAllowedWorkspaceRoute(["workspace", "agents"], "LOCAL_ADMIN"), false);
  assert.equal(isAllowedWorkspaceRoute(["company", "agents"], "ACCOUNTANT"), false);
  assert.equal(isAllowedWorkspaceRoute(["company", "agents", "x1"], "LOCAL_ADMIN"), false, "no detail address");
});

test("Agents sits under Dashboard in Home for the local admin and the accountant, with the assistant on or off", () => {
  for (const role of ["ACCOUNTANT", "LOCAL_ADMIN"] as const) {
    for (const ai of [false, true]) {
      const sections = jobNavigation(role, ai);
      assert.deepEqual(sections[0].items.map(({ label }) => label), ai ? ["Dashboard", "AI Inbox", "Agents"] : ["Dashboard", "Agents"], `${role} ai=${ai}`);
      const agents = navTopLevel(sections).filter(({ page }) => page === "agents");
      assert.equal(agents.length, 1);
      assert.equal(agents[0].icon, "agents");
      assert.equal(navLeaves(sections).filter(({ page }) => page === "agents").length, 1);
      const area = role === "LOCAL_ADMIN" ? "company" : "workspace";
      assert.equal(navHref(area, agents[0]), `/${area}/agents`);
    }
  }
});

test("the Super Admin's menu has no Agents entry (its console has no company to read)", () => {
  const shell = readFileSync(join(process.cwd(), "src", "components", "common", "layout", "app-shell.tsx"), "utf8");
  const start = shell.indexOf("const adminNav");
  const end = shell.indexOf("] as const;", start);
  assert.ok(start > 0 && end > start, "the Super Admin menu is where this test looks for it");
  assert.doesNotMatch(shell.slice(start, end), /"agents"/);
});

test("both role areas render the page, and the company area has its own page file", () => {
  for (const area of ["users", "localadmin"]) {
    const routes = readFileSync(join(process.cwd(), "src", "features", area, "route-content.tsx"), "utf8");
    assert.match(routes, /case "agents": return <AgentsPage \/>;/, area);
  }
  const page = readFileSync(join(process.cwd(), "src", "app", "(localadmin)", "company", "agents", "page.tsx"), "utf8");
  assert.match(page, /path=\{\["company", "agents"\]\}/);
});
