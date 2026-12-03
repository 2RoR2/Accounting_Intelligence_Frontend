/** Ask AccordAI panel: facts and sources, refusal and fallback states, model text is never HTML, the flag-off case. */
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import React, { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

// tsx compiles JSX with the classic runtime; the components rely on Next's automatic one.
(globalThis as { React?: typeof React }).React = React;
import { AnswerView, SourcesList } from "../src/features/common/assistant/answer-view";
import { FigurePill } from "../src/features/common/figures/figure-pill";
import { GENERAL_LABEL, RAIL_TOPICS, assistantStatus, composerKeyAction, dropListedFacts, formatFactValue, fullScreenKey, isAskHash, normaliseAnswer, pageFromPath, safeHref, splitAnswer, wireContext } from "../src/features/common/assistant/assistant-logic";
import { AskButtonView, ExplainThisButton } from "../src/features/common/assistant/assistant-panel";
import { createAssistantStore, friendlyError, type AssistantClient, type TextStorage } from "../src/features/common/assistant/assistant-store";
import { mockAsk, mockSuggestions, mockTiming } from "../src/features/common/assistant/mock";
import type { AssistantAnswer } from "../src/features/common/assistant/types";
import { ApiError } from "../src/lib/api/client";

const source = (path: string) => readFileSync(new URL(`../src/${path}`, import.meta.url), "utf8");

const answer = (patch: Partial<AssistantAnswer> = {}): AssistantAnswer => ({
  answer: "Expenses were {{f1}} in November, up {{f2}} on October.",
  facts: [
    { id: "f1", label: "Expenses, Nov 2026", value: "18,420.00", unit: "RM", href: "/workspace/reports/profit-and-loss?period=2026-11" },
    { id: "f2", label: "Change from October", value: "3,160.00", unit: "RM", href: "/workspace/reports/profit-and-loss?compare=2026-10" },
  ],
  citations: [{ label: "Profit and loss, November 2026", href: "/workspace/reports/profit-and-loss" }, { label: "Supplier bills", href: null }],
  refused: false, fallback: false, suggestions: ["Which bills are due next week?"], auditId: "9f3a1c2e77aa",
  toolsUsed: ["compare_periods"], model: "gpt-oss-20b",
  kind: "answer", capabilities: [], help: null, closest: [], visual: null, memory: null, sections: null, general: null,
  ...patch,
});

/* ---------- Links ---------- */

test("a link is used only when it is an in-app path from the server", () => {
  assert.equal(safeHref("/workspace/reports/profit-and-loss?period=2026-11#top"), "/workspace/reports/profit-and-loss?period=2026-11#top");
  for (const bad of ["https://evil.example/x", "http://localhost/x", "//evil.example", "javascript:alert(1)", "\\\\evil", "/ok\\evil", "/with space", "/tab\there", "data:text/html,x", "", "   ", null, undefined, 42, {}]) {
    assert.equal(safeHref(bad), null, String(bad));
  }
  assert.equal(safeHref(`/${"a".repeat(600)}`), null);
});

test("the panel never builds a link from an id: every href goes through safeHref", () => {
  for (const file of ["answer-view.tsx", "assistant-panel.tsx", "assistant-store.ts"]) {
    // Comments may name the rule ("no dangerouslySetInnerHTML"); only code counts.
    const code = source(`features/common/assistant/${file}`).replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");
    assert.doesNotMatch(code, /dangerouslySetInnerHTML|innerHTML|insertAdjacentHTML|document\.write|\beval\(/, file);
  }
  assert.match(source("features/common/assistant/answer-view.tsx"), /safeHref\(fact\.href\)/);
  assert.match(source("features/common/assistant/answer-view.tsx"), /safeHref\(citation\.href\)/);
});

/* ---------- Parsing ---------- */

test("a response is trimmed to the contract: unknown fields, bad hrefs and duplicate facts are dropped", () => {
  const parsed = normaliseAnswer({
    answer: "Hello", extra: "ignored", refused: "yes", fallback: true,
    facts: [
      { id: "f1", label: "A", value: "1.00", unit: "RM", href: "javascript:alert(1)" },
      { id: "f1", label: "dup", value: "9", unit: null, href: "/x" },
      { id: "", label: "no id", value: "1" },
      { id: "f2", label: "B", value: "", href: "/x" },
      "junk", null,
      { id: "f3", label: "C", value: "3", unit: "%", href: "/ok" },
    ],
    citations: [{ label: "R", href: "https://evil.example" }, { label: "R", href: "https://evil.example" }, { label: "", href: "/x" }, { label: "S", href: "/s" }],
    suggestions: ["Q1", "  ", 5, "Q2", "Q3", "Q4", "Q5"], auditId: "abc",
  });
  assert.equal(parsed.refused, false, "only a real true refuses");
  assert.equal(parsed.fallback, true);
  assert.deepEqual(parsed.facts.map((fact) => [fact.id, fact.href]), [["f1", null], ["f3", "/ok"]]);
  assert.deepEqual(parsed.citations, [{ label: "R", href: null }, { label: "S", href: "/s" }]);
  assert.deepEqual(parsed.suggestions, ["Q1", "Q2", "Q3", "Q4"]);
  assert.deepEqual(normaliseAnswer(null), { answer: "", facts: [], citations: [], refused: false, fallback: false, suggestions: [], auditId: null, toolsUsed: [], model: null,
    kind: "answer", capabilities: [], help: null, closest: [], visual: null, memory: null, sections: null, general: null });
  const extras = normaliseAnswer({ toolsUsed: ["compare_periods", "x; DROP", 5, "ageing"], model: "gpt-oss-20b" });
  assert.deepEqual(extras.toolsUsed, ["compare_periods", "ageing"]);
  assert.equal(extras.model, "gpt-oss-20b");
});

test("{{f1}} markers become chips in place; unknown markers are dropped; unused facts go to the Figures row", () => {
  const { segments, loose } = splitAnswer("A {{f1}} and {{ f2 }} then {{f9}} end", answer().facts);
  assert.deepEqual(segments.map((segment) => (segment.type === "text" ? segment.text : `<${segment.fact.id}>`)), ["A ", "<f1>", " and ", "<f2>", " then ", " end"]);
  assert.deepEqual(loose, []);
  assert.deepEqual(splitAnswer("No markers here", answer().facts).loose.map((fact) => fact.id), ["f1", "f2"]);
});

test("a figure reads 'RM 18,420.00', '6 bills' or '12%', and the unit is never doubled", () => {
  assert.equal(formatFactValue({ value: "18,420.00", unit: "RM" }), "RM 18,420.00");
  assert.equal(formatFactValue({ value: "RM 18,420.00", unit: "RM" }), "RM 18,420.00");
  assert.equal(formatFactValue({ value: "6", unit: "bills" }), "6 bills");
  assert.equal(formatFactValue({ value: "12", unit: "%" }), "12%");
  assert.equal(formatFactValue({ value: "42", unit: null }), "42");
});

test("the backend's units read naturally: MYR gets 'RM' and thousands separators, count, date and text are shown as sent", () => {
  assert.equal(formatFactValue({ value: "4210.00", unit: "MYR" }), "RM 4,210.00");
  assert.equal(formatFactValue({ value: "1234567.50", unit: "MYR" }), "RM 1,234,567.50");
  assert.equal(formatFactValue({ value: "-3160.00", unit: "MYR" }), "-RM 3,160.00");
  assert.equal(formatFactValue({ value: "6", unit: "count" }), "6");
  assert.equal(formatFactValue({ value: "2026-12-04", unit: "date" }), "2026-12-04");
  assert.equal(formatFactValue({ value: "Seladah Utilities", unit: "text" }), "Seladah Utilities");
  assert.equal(formatFactValue({ value: "n/a", unit: "MYR" }), "RM n/a", "a value that is not a plain number is left alone");
});

test("a rule-based answer's '- label: value' lines are shown once, as the figures below them", () => {
  const facts: AssistantAnswer["facts"] = [
    { id: "f1", label: "Bills due in the next 7 days", value: "6", unit: "count", href: "/workspace/reports?report=ageing" },
    { id: "f2", label: "Total due", value: "21703.75", unit: "MYR", href: "/workspace/reports?report=ageing" },
    { id: "f3", label: "Change in income", value: "-2200.70", unit: "MYR", href: null },
  ];
  const text = "Here are the figures from the ageing report:\n- Bills due in the next 7 days: 6\n- Total due: RM 21,703.75\n- Change in income: -RM 2,200.70\n- A note the facts do not cover: 5\n\nMore figures are listed below.";
  assert.equal(dropListedFacts(text, facts), "Here are the figures from the ageing report:\n- A note the facts do not cover: 5\n\nMore figures are listed below.");
  assert.equal(dropListedFacts("No list here", facts), "No list here");
  assert.equal(dropListedFacts(text, []), text, "with no facts nothing is dropped");
  // A line whose value differs from the fact's stays, so a mismatch is never hidden.
  assert.match(dropListedFacts("Intro\n- Total due: RM 99.00", facts), /RM 99\.00/);
  const html = renderToStaticMarkup(createElement(AnswerView, { answer: answer({ answer: text, facts }) }));
  assert.equal((html.match(/>RM 21,703\.75</g) ?? []).length, 1, "the figure is shown once (the chip's aria-label is the only other mention)");
  assert.match(html, /-RM 2,200\.70/);
});

test("every figure is folded behind one 'N figures · view' line, as a label and value table", () => {
  const facts = Array.from({ length: 9 }, (_, i) => ({ id: `f${i + 1}`, label: `Figure ${i + 1}`, value: `${i + 1}`, unit: "count", href: null }));
  const html = renderToStaticMarkup(createElement(AnswerView, { answer: answer({ answer: "Here you go.", facts }) }));
  assert.match(html, /<details class="ask-figs"><summary>9 figures · view<\/summary>/);
  assert.doesNotMatch(html, /<details class="ask-figs" open/, "folded by default");
  assert.equal((html.match(/<th scope="row">Figure \d<\/th>/g) ?? []).length, 9, "nothing is dropped from the table");
  assert.match(renderToStaticMarkup(createElement(AnswerView, { answer: answer({ answer: "One.", facts: facts.slice(0, 1) }) })), /1 figure · view/);
});

test("a fact label that carries the server's 'text hidden' notice is shown as plain text", () => {
  const label = "Supplier [text hidden: it reads like an instruction; open the record to see it]";
  const html = renderToStaticMarkup(createElement(AnswerView, { answer: answer({ answer: "Done.", facts: [{ id: "f1", label, value: "1", unit: "count", href: "/workspace/purchases/abc" }] }) }));
  assert.match(html, /text hidden: it reads like an instruction/);
});

test("the context sent to the backend includes the document id, and nothing it would reject", () => {
  assert.deepEqual(wireContext({ page: "documents", documentId: "0b0e6f5e-1111-4222-8333-444455556666", label: "INV-1", foo: "bar" } as never),
    { page: "documents", documentId: "0b0e6f5e-1111-4222-8333-444455556666" });
});

test("the 'How this was answered' note names the tools, and says when no model was used", () => {
  const withModel = renderToStaticMarkup(createElement(AnswerView, { answer: answer() }));
  assert.match(withModel, /<summary>2 sources · how this was answered · ref 9f3a1c2e<\/summary>/, "one folded footer line");
  assert.match(withModel, /compare periods/);
  assert.match(withModel, /Worded by gpt-oss-20b/);
  const rules = renderToStaticMarkup(createElement(AnswerView, { answer: answer({ fallback: true, model: null, toolsUsed: ["cash_position", "ageing"] }) }));
  assert.match(rules, /cash position, then ageing/);
  assert.match(rules, /No AI model was used/);
  assert.doesNotMatch(renderToStaticMarkup(createElement(AnswerView, { answer: answer({ toolsUsed: [] }) })), /how this was answered/i);
});

test("only the four documented context keys are sent, and the page comes from the path", () => {
  assert.deepEqual(wireContext({ page: "reports", reportType: "profit-and-loss", period: "2026-11", label: "P&L Nov", recordId: " ", extra: "x" } as never),
    { page: "reports", reportType: "profit-and-loss", period: "2026-11" });
  assert.equal(pageFromPath("/workspace/reports/profit-and-loss"), "reports");
  assert.equal(pageFromPath("/company/dashboard"), "dashboard");
  assert.equal(pageFromPath("/"), "");
});

test("Enter sends, Shift+Enter adds a line, and text still being composed is left alone", () => {
  assert.equal(composerKeyAction({ key: "Enter", shiftKey: false }), "send");
  assert.equal(composerKeyAction({ key: "Enter", shiftKey: true }), "newline");
  assert.equal(composerKeyAction({ key: "Enter", shiftKey: false, isComposing: true }), "none");
  assert.equal(composerKeyAction({ key: "a", shiftKey: false }), "none");
});

/* ---------- Rendering: facts and sources ---------- */

test("an answer shows each cited figure as a short pill that links to its record, and a folded Sources list", () => {
  const html = renderToStaticMarkup(createElement(AnswerView, { answer: answer() }));
  assert.match(html, /Expenses were /);
  assert.match(html, /<a class="fig-pill"[^>]*href="\/workspace\/reports\/profit-and-loss\?period=2026-11"[^>]*>RM 18,420<\/a>/);
  assert.match(html, />RM 3,160<\/a>/);
  assert.match(html, /aria-label="Expenses, Nov 2026: RM 18,420\.00\. Open the source\."/, "the exact value and label are one focus away");
  assert.match(html, /data-tip="Expenses, Nov 2026: RM 18,420\.00"/, "and one hover away");
  assert.match(html, /<h4>Sources<\/h4>/);
  assert.match(html, /<a[^>]*href="\/workspace\/reports\/profit-and-loss"[^>]*>Profit and loss, November 2026/);
  assert.match(html, /<span>Supplier bills<\/span>/, "a source with no link is plain text");
  assert.match(html, /ref 9f3a1c2e/);
  assert.doesNotMatch(html, /ask-chip|ask-facts/, "no rows of long chips");
});

test("figures the text does not place are still one click away, in the folded table", () => {
  const html = renderToStaticMarkup(createElement(AnswerView, { answer: answer({ answer: "Here are the figures." }) }));
  assert.match(html, /2 figures · view/);
  assert.match(html, /<th scope="row">Expenses, Nov 2026<\/th><td><a [^>]*href="\/workspace\/reports\/profit-and-loss\?period=2026-11"[^>]*>RM 18,420\.00/);
  assert.match(html, /Change from October/);
});

test("a figure without a link is a plain pill, not a dead link", () => {
  const html = renderToStaticMarkup(createElement(FigurePill, { figure: { id: "f1", label: "Count", display: "6 bills", href: null } }));
  assert.match(html, /^<span class="fig-pill is-static"/);
  assert.doesNotMatch(html, /<a /);
  assert.equal(renderToStaticMarkup(createElement(SourcesList, { citations: [] })), "");
});

test("follow-up questions appear only when the panel can ask them", () => {
  assert.doesNotMatch(renderToStaticMarkup(createElement(AnswerView, { answer: answer() })), /ask-followup/);
  const html = renderToStaticMarkup(createElement(AnswerView, { answer: answer(), onAsk: () => {} }));
  assert.match(html, /<button[^>]*class="ask-followup"[^>]*>Which bills are due next week\?<\/button>/);
});

/* ---------- Rendering: fallback and refusal ---------- */

test("a rule-based answer carries the 'Answered without the AI model' badge; a model answer does not", () => {
  assert.match(renderToStaticMarkup(createElement(AnswerView, { answer: answer({ fallback: true }) })), /Answered without the AI model/);
  assert.doesNotMatch(renderToStaticMarkup(createElement(AnswerView, { answer: answer() })), /Answered without the AI model/);
});

test("a refusal is a short card: the one clear line, then the server's reason", () => {
  const html = renderToStaticMarkup(createElement(AnswerView, {
    answer: answer({ refused: true, facts: [], answer: "I cannot post bills. Use the Review queue.", citations: [{ label: "Review queue", href: "/workspace/review" }] }),
  }));
  assert.match(html, /class="ask-answer is-refused"/);
  assert.match(html, /<p class="ask-refusal-line">I can(&#x27;|')t post, pay, send or calculate tax\. I can answer questions about your books\.<\/p>/);
  assert.match(html, /<p class="ask-refusal-detail">I cannot post bills\. Use the Review queue\.<\/p>/);
  assert.doesNotMatch(html, /ask-figs|ask-visual/, "no figures on a refusal");
  assert.match(html, /aria-label="AccordAI cannot help with this"/);
  assert.doesNotMatch(renderToStaticMarkup(createElement(AnswerView, { answer: answer() })), /is-refused/);
});

/* ---------- Model text is never HTML ---------- */

test("model text is shown as text: tags, event handlers and Markdown stay inert", () => {
  const hostile = `<img src=x onerror="alert(1)"><script>alert(2)</script> **bold** [click](javascript:alert(3)) {{f1}}`;
  const html = renderToStaticMarkup(createElement(AnswerView, {
    answer: answer({
      answer: hostile,
      facts: [{ id: "f1", label: "<b>Label</b>", value: "<i>9</i>", unit: "RM", href: "javascript:alert(4)" }],
      citations: [{ label: "<script>x</script>", href: "https://evil.example/phish" }],
      suggestions: ["<img src=y onerror=alert(5)>"],
    }),
    onAsk: () => {},
  }));
  // The angle brackets arrive as entities, so no element is created from the model's text.
  assert.doesNotMatch(html, /<img|<script|<b>|<i>/);
  assert.match(html, /&lt;img src=x onerror=&quot;alert\(1\)&quot;&gt;/);
  assert.match(html, /&lt;script&gt;alert\(2\)&lt;\/script&gt;/);
  assert.match(html, /\*\*bold\*\*/, "Markdown is not rendered");
  assert.match(html, /\[click\]\(javascript:alert\(3\)\)/, "a Markdown link stays text");
  // A hostile href is dropped by the response parser, and the view refuses it again on its own.
  assert.doesNotMatch(html, /href="(javascript|https?:)/);
  const parsed = normaliseAnswer({ answer: hostile, facts: [{ id: "f1", label: "L", value: "9", href: "javascript:alert(4)" }], citations: [{ label: "S", href: "https://evil.example" }] });
  assert.equal(parsed.facts[0].href, null);
  assert.equal(parsed.citations[0].href, null);
});

test("a user's own question is rendered as text too", () => {
  const code = source("features/common/assistant/assistant-panel.tsx");
  assert.match(code, /<p>\{turn\.question\}<\/p>/);
});

/* ---------- The flag-off case ---------- */

test("the Ask button shows only when the assistant is on: not while checking, not when off, not for other roles", () => {
  const view = (availability: "checking" | "on" | "off", hosted = true) => renderToStaticMarkup(createElement(AskButtonView, { availability, hosted, open: false, onClick: () => {} }));
  assert.match(view("on"), /Ask AccordAI/);
  assert.match(view("on"), /aria-haspopup="dialog"/);
  assert.equal(view("checking"), "");
  assert.equal(view("off"), "");
  assert.equal(view("on", false), "", "no host mounted (a super admin, a public page)");
  // "Explain this" buttons hide the same way (nothing is hosted during server rendering).
  assert.equal(renderToStaticMarkup(createElement(ExplainThisButton, { context: { reportType: "profit-and-loss" } })), "");
});

test("the shell offers the assistant to accountants and local admins only", () => {
  const shell = source("components/common/layout/app-shell.tsx");
  assert.match(shell, /\(isAccountant \|\| isCompanyAdmin\) && <AskAssistantButton \/>/);
  assert.match(shell, /\(isAccountant \|\| isCompanyAdmin\) && <AssistantHost user=\{user\} pathname=\{pathname\} \/>/);
});

type Call = { question: string; context: object };
function fakeClient(overrides: Partial<AssistantClient> = {}) {
  const asked: Call[] = [];
  const client: AssistantClient = {
    ask: async (question, context) => { asked.push({ question, context }); return answer(); },
    suggestions: async () => ["Why were expenses higher?", "Which bills are due?"],
    isOff: (error) => error instanceof ApiError && (error.status === 403 || error.status === 404),
    ...overrides,
  };
  return { client, asked };
}
function memoryStorage(): TextStorage & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return { data, getItem: (key) => data.get(key) ?? null, setItem: (key, value) => void data.set(key, value), removeItem: (key) => void data.delete(key) };
}

test("a 403 from the suggestions check keeps the assistant off: nothing opens, nothing is stored", async () => {
  const { client } = fakeClient({ suggestions: async () => { throw new ApiError("AI_ASSIST is off", 403); } });
  const storage = memoryStorage();
  const store = createAssistantStore(client, () => storage);
  store.mount("u1", "dashboard");
  await store.settled();
  assert.equal(store.getState().availability, "off");
  assert.equal(store.open({ question: "hello" }), false);
  assert.equal(store.getState().open, false);
  assert.equal(store.send("hello"), false);
  assert.equal(storage.data.size, 0);
});

test("a 403 on an ask (the flag was switched off meanwhile) closes the panel and clears the chat", async () => {
  const { client } = fakeClient({ ask: async () => { throw new ApiError("off", 403); } });
  const storage = memoryStorage();
  const store = createAssistantStore(client, () => storage);
  store.mount("u1", "dashboard");
  await store.settled();
  store.open();
  assert.equal(store.getState().open, true);
  store.send("hello");
  await store.settled();
  assert.equal(store.getState().availability, "off");
  assert.equal(store.getState().open, false);
  assert.deepEqual(store.getState().turns, []);
  assert.equal(storage.data.size, 0);
});

test("a network blip while checking does not hide the assistant; a 401 leaves it hidden until sign-in", async () => {
  const blip = createAssistantStore(fakeClient({ suggestions: async () => { throw new Error("Unable to reach the backend API."); } }).client, () => null);
  blip.mount("u1", "dashboard");
  await blip.settled();
  assert.equal(blip.getState().availability, "on");
  assert.ok(blip.getState().suggestions.dashboard.length > 0, "static starter questions are offered");
  const signedOut = createAssistantStore(fakeClient({ suggestions: async () => { throw new ApiError("expired", 401); } }).client, () => null);
  signedOut.mount("u1", "dashboard");
  await signedOut.settled();
  assert.equal(signedOut.getState().availability, "checking");
});

/* ---------- The conversation ---------- */

test("asking sends the question with the page context and keeps the answer", async () => {
  const { client, asked } = fakeClient();
  const store = createAssistantStore(client, () => memoryStorage());
  store.mount("u1", "reports");
  await store.settled();
  assert.deepEqual(store.getState().suggestions.reports, ["Why were expenses higher?", "Which bills are due?"]);
  assert.equal(store.open(), true);
  assert.equal(store.send("  why were expenses higher?  "), true);
  assert.equal(store.getState().turns[0].state, "pending");
  assert.equal(store.send("a second one while waiting"), false, "one question at a time");
  await store.settled();
  assert.deepEqual(asked, [{ question: "why were expenses higher?", context: { page: "reports" } }]);
  assert.equal(store.getState().turns[0].state, "done");
  assert.equal(store.getState().turns[0].answer?.facts.length, 2);
  assert.equal(store.send("   "), false);
  assert.equal(store.send("x".repeat(900)), true);
  await store.settled();
  assert.equal(asked[1].question.length, 500);
});

test("an 'Explain this' button opens the panel about one report and sends its question at once", async () => {
  const { client, asked } = fakeClient();
  const store = createAssistantStore(client, () => memoryStorage());
  store.mount("u1", "reports");
  await store.settled();
  assert.equal(store.open({ context: { reportType: "profit-and-loss", period: "2026-11", label: "Profit and loss, Nov 2026" }, question: "Explain this report" }), true);
  await store.settled();
  assert.deepEqual(asked[0], { question: "Explain this report", context: { page: "reports", reportType: "profit-and-loss", period: "2026-11" } });
  assert.equal(store.getState().turns[0].label, "Profit and loss, Nov 2026");
  assert.equal(store.getState().open, true);
  // The context belongs to its page.
  store.setPage("documents");
  assert.equal(store.getState().pinned, null);
});

test("an Explain request made before the first check answers is held, then sent", async () => {
  const { client, asked } = fakeClient();
  const store = createAssistantStore(client, () => null);
  store.mount("u1", "reports");
  assert.equal(store.getState().availability, "checking");
  assert.equal(store.open({ question: "Explain this" }), true, "accepted, not lost");
  await store.settled();
  assert.equal(store.getState().open, true);
  assert.equal(asked[0].question, "Explain this");
});

test("the panel stays open when the shell remounts on another page, and closes for a different user", async () => {
  const store = createAssistantStore(fakeClient().client, () => memoryStorage());
  const unmount = store.mount("u1", "dashboard");
  await store.settled();
  store.open();
  unmount();
  assert.equal(store.getState().hosted, false);
  assert.equal(store.getState().open, true, "kept for the next page");
  store.mount("u1", "reports");
  assert.equal(store.getState().open, true);
  assert.equal(store.getState().page, "reports");
  store.mount("u2", "dashboard");
  assert.equal(store.getState().open, false, "another user never inherits an open panel");
});

test("without a mounted panel (a super admin, a public page) openAssistant does nothing", () => {
  const store = createAssistantStore(fakeClient().client, () => null);
  assert.equal(store.open({ question: "hi" }), false);
  assert.equal(store.getState().open, false);
});

test("a failed question shows an error with Try again, and the retry answers the same question", async () => {
  let fail = true;
  const { client, asked } = fakeClient({ ask: async (question) => { asked.push({ question, context: {} }); if (fail) throw new ApiError("raw backend detail 500", 500); return answer(); } });
  const store = createAssistantStore(client, () => memoryStorage());
  store.mount("u1", "dashboard");
  await store.settled();
  store.open();
  store.send("How much cash?");
  await store.settled();
  const failed = store.getState().turns[0];
  assert.equal(failed.state, "error");
  assert.doesNotMatch(failed.error ?? "", /raw backend detail/, "the user sees plain words, not the server's text");
  assert.match(failed.error ?? "", /try again/i);
  fail = false;
  assert.equal(store.retry(failed.id), true);
  await store.settled();
  assert.equal(store.getState().turns.length, 1, "the retry answers in place");
  assert.equal(store.getState().turns[0].state, "done");
  assert.equal(store.retry(failed.id), false, "only a failed question can be retried");
});

test("errors are worded for the person: busy, signed out, offline, anything else", () => {
  assert.match(friendlyError(new ApiError("x", 429)), /answered a lot of questions/);
  assert.match(friendlyError(new ApiError("x", 401)), /Sign in again/);
  assert.equal(friendlyError(new Error("Unable to reach the backend API. Check your connection, then try again.")), "Unable to reach the backend API. Check your connection, then try again.");
  assert.match(friendlyError(new Error("TypeError: x is undefined")), /could not answer that just now/);
});

test("New chat clears the thread, and an answer that arrives afterwards is ignored", async () => {
  let release: (value: AssistantAnswer) => void = () => {};
  const { client } = fakeClient({ ask: () => new Promise<AssistantAnswer>((resolve) => { release = resolve; }) });
  const store = createAssistantStore(client, () => memoryStorage());
  store.mount("u1", "dashboard");
  await store.settled();
  store.open();
  store.send("slow one");
  store.newChat();
  release(answer());
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.deepEqual(store.getState().turns, []);
});

/* ---------- Kept per tab, in sessionStorage ---------- */

test("the conversation is kept per signed-in user in the tab's storage and restored on the next mount", async () => {
  const storage = memoryStorage();
  const first = createAssistantStore(fakeClient().client, () => storage);
  first.mount("u1", "dashboard");
  await first.settled();
  first.open();
  first.send("Which bills are due?");
  await first.settled();
  assert.deepEqual([...storage.data.keys()], ["accordai-assistant:v1:u1"]);
  const reloaded = createAssistantStore(fakeClient().client, () => storage);
  reloaded.mount("u1", "dashboard");
  assert.equal(reloaded.getState().turns[0].question, "Which bills are due?");
  assert.equal(reloaded.getState().turns[0].state, "done");
  const other = createAssistantStore(fakeClient().client, () => storage);
  other.mount("u2", "dashboard");
  assert.deepEqual(other.getState().turns, [], "another user on the same tab starts empty");
});

test("a question that was cut off by a reload comes back as a retryable error, not a spinner", () => {
  const storage = memoryStorage();
  storage.setItem("accordai-assistant:v1:u1", JSON.stringify([{ id: "t1", question: "Slow", context: {}, state: "pending" }, { id: "t2", question: 5 }, "junk"]));
  const store = createAssistantStore(fakeClient().client, () => storage);
  store.mount("u1", "dashboard");
  assert.equal(store.getState().turns.length, 1);
  assert.equal(store.getState().turns[0].state, "error");
});

test("storage that is blocked, full or corrupt never breaks the panel", async () => {
  const hostile: TextStorage = { getItem: () => { throw new Error("blocked"); }, setItem: () => { throw new Error("full"); }, removeItem: () => { throw new Error("blocked"); } };
  const store = createAssistantStore(fakeClient().client, () => hostile);
  store.mount("u1", "dashboard");
  await store.settled();
  store.open();
  store.send("Still works?");
  await store.settled();
  assert.equal(store.getState().turns[0].state, "done");
  const corrupt = memoryStorage();
  corrupt.setItem("accordai-assistant:v1:u1", "{not json");
  const again = createAssistantStore(fakeClient().client, () => corrupt);
  again.mount("u1", "dashboard");
  assert.deepEqual(again.getState().turns, []);
  const none = createAssistantStore(fakeClient().client, () => null);
  none.mount("u1", "dashboard");
  await none.settled();
  none.open();
  assert.equal(none.send("No storage at all"), true);
  assert.match(source("features/common/assistant/assistant-store.ts"), /try \{[\s\S]*sessionStorage[\s\S]*\} catch/);
});

/* ---------- The mock follows the contract ---------- */

test("the mock answers in the contract's shape, refuses write requests, and can play the flag-off case", async () => {
  mockTiming.scale = 0;
  const normal = normaliseAnswer(await mockAsk("Why were expenses higher in November?", { page: "reports" }, "1"));
  assert.equal(normal.refused, false);
  assert.ok(normal.facts.length >= 2 && normal.citations.length >= 1 && normal.auditId);
  assert.ok(normal.facts.every((fact) => fact.href?.startsWith("/")));
  const refused = normaliseAnswer(await mockAsk("Please post this bill and email the supplier", {}, "1"));
  assert.equal(refused.refused, true);
  assert.deepEqual(refused.facts, []);
  assert.equal(normaliseAnswer(await mockAsk("How much cash do we have?", {}, "1")).fallback, true);
  await assert.rejects(() => mockAsk("anything", {}, "off"), (error: unknown) => error instanceof ApiError && error.status === 403);
  await assert.rejects(() => mockSuggestions("reports", "off"), (error: unknown) => error instanceof ApiError && error.status === 403);
  assert.equal((await mockSuggestions("reports", "1")).length, 4);
});

/* ---------- Smart ask: small talk, the guide, "not yet", visuals, follow-up history, status ---------- */

test("the smart-ask fields are read safely: unknown kinds, bad visuals and bad memory are dropped", () => {
  const raw = {
    answer: "Sales by customer.", refused: false, kind: "answer",
    facts: [{ id: "f1", label: "Sales to Senduduk", value: "900.00", unit: "MYR", href: "/company/reports" },
      { id: "f2", label: "Total sales in the period", value: "1200.00", unit: "MYR", href: "/company/reports" }],
    visual: { kind: "ranking", title: "Sales by customer", items: [{ factId: "f1", label: "Senduduk" }, { factId: "f9", label: "Ghost" }], totalFactId: "f2" },
    memory: { tool: "sales_by_customer", args: { from_date: "2026-11-01", to_date: "2026-11-30", nested: { a: 1 }, "bad key": 1 } },
    closest: ["a", "b", "c", "d"], capabilities: [{ title: "Ignored for an answer", examples: ["x"] }],
  };
  const parsed = normaliseAnswer(raw);
  assert.equal(parsed.kind, "answer");
  assert.deepEqual(parsed.visual?.items, [{ factId: "f1", label: "Senduduk" }], "a visual never names a fact that did not come back");
  assert.equal(parsed.visual?.totalFactId, "f2");
  assert.deepEqual(parsed.memory, { tool: "sales_by_customer", args: { from_date: "2026-11-01", to_date: "2026-11-30" } });
  assert.equal(parsed.closest.length, 3);
  assert.deepEqual(parsed.capabilities, [], "topics belong to small talk only");
  assert.equal(normaliseAnswer({ ...raw, kind: "<script>" }).kind, "answer");
  assert.equal(normaliseAnswer({ ...raw, refused: true, kind: "answer" }).kind, "refused");
  assert.equal(normaliseAnswer({ ...raw, memory: { tool: "DROP TABLE", args: {} } }).memory, null);
  assert.equal(normaliseAnswer({ ...raw, visual: { kind: "trend", items: [], months: ["2026-10"], series: [{ name: "x", factIds: ["f1", "f2"] }] } }).visual, null,
    "a trend needs one fact per month");
  const old = normaliseAnswer({ answer: "ok", facts: [], citations: [], refused: false });
  assert.equal(old.kind, "answer");
  assert.deepEqual([old.capabilities, old.closest, old.help, old.visual, old.memory], [[], [], null, null, null]);
});

test("a greeting shows the topics card, and each example question can be asked", () => {
  const html = renderToStaticMarkup(createElement(AnswerView, {
    answer: answer({ kind: "smalltalk", answer: "Hi! I'm Ask AccordAI.", facts: [], citations: [], toolsUsed: [], model: null, suggestions: [],
      capabilities: [{ id: "owed", title: "Money owed and due", description: "Receivables and payables.", examples: ["Which invoices are overdue?", "Which bills are due next week?"] }] }),
    onAsk: () => {},
  }));
  assert.match(html, /Hi! I&#x27;m Ask AccordAI\./);
  assert.match(html, /aria-label="What you can ask"/);
  assert.match(html, /Money owed and due/);
  assert.equal((html.match(/class="ask-topic-q"/g) ?? []).length, 2);
  assert.doesNotMatch(html, /ask-refusal/, "a greeting is not a refusal");
});

test("a guide answer says where it comes from and links to the help page", () => {
  const html = renderToStaticMarkup(createElement(AnswerView, {
    answer: answer({ kind: "help", answer: "A bill is what a supplier asks you to pay.", facts: [], toolsUsed: [], model: null,
      help: { id: "bill-vs-credit-note", title: "Bill or credit note?", source: "AccordAI guide", href: "/help#bill-vs-credit-note" },
      citations: [{ label: "AccordAI guide: Bill or credit note?", href: "/help" }] }),
  }));
  assert.match(html, /From the AccordAI guide/);
  assert.match(html, /href="\/help#bill-vs-credit-note"/);
  assert.match(html, /A bill is what a supplier asks you to pay\./);
});

test("an unknown question is 'not yet' with the closest questions, not the refusal card", () => {
  const closest = ["How much did we sell this month?", "Show sales by customer this month", "Which invoices are overdue?"];
  const html = renderToStaticMarkup(createElement(AnswerView, {
    answer: answer({ kind: "unknown", answer: "I can't answer that yet. These are the closest questions I can answer:", facts: [], citations: [],
      toolsUsed: [], model: null, closest, suggestions: closest }),
    onAsk: () => {},
  }));
  assert.match(html, /aria-label="AccordAI cannot answer this yet"/);
  assert.equal((html.match(/class="ask-closest"/g) ?? []).length, 3);
  assert.doesNotMatch(html, /ask-refusal/);
  assert.doesNotMatch(html, /class="ask-followup"/, "the closest questions are not repeated as chips");
});

test("a ranking and a monthly trend are drawn from the server's facts, with links", () => {
  const href = "/company/reports?view=business-summary";
  const ranking = renderToStaticMarkup(createElement(AnswerView, { answer: answer({
    answer: "Senduduk bought the most.", toolsUsed: ["sales_by_customer"],
    facts: [{ id: "f1", label: "Sales to Senduduk", value: "900.00", unit: "MYR", href }, { id: "f2", label: "Sales to Pauh", value: "300.00", unit: "MYR", href },
      { id: "f3", label: "Total sales in the period", value: "1200.00", unit: "MYR", href }],
    visual: { kind: "ranking", title: "Sales by customer", items: [{ factId: "f1", label: "Senduduk" }, { factId: "f2", label: "Pauh" }], totalFactId: "f3" },
  }) }));
  assert.match(ranking, /Sales by customer/);
  assert.match(ranking, /RM 900\.00/);
  assert.match(ranking, /RM 1,200\.00/);
  assert.match(ranking, /width:100\.0%/);
  assert.match(ranking, /width:33\.3%/);
  const trend = renderToStaticMarkup(createElement(AnswerView, { answer: answer({
    answer: "Cash in and out by month.", toolsUsed: ["cash_in_out_by_month"],
    facts: [{ id: "f1", label: "Cash in, 2026-10", value: "2000.00", unit: "MYR", href }, { id: "f2", label: "Cash out, 2026-10", value: "1500.00", unit: "MYR", href },
      { id: "f3", label: "Cash in, 2026-11", value: "1000.00", unit: "MYR", href }, { id: "f4", label: "Cash out, 2026-11", value: "500.00", unit: "MYR", href }],
    visual: { kind: "trend", title: "Cash in and out by month", items: [], months: ["2026-10", "2026-11"],
      series: [{ name: "Cash in", factIds: ["f1", "f3"] }, { name: "Cash out", factIds: ["f2", "f4"] }] },
  }) }));
  assert.match(trend, /Cash in and out by month/);
  assert.equal((trend.match(/class="ask-trend-row/g) ?? []).length, 4);
  assert.match(trend, /Cash out/);
  const chart = trend.slice(trend.indexOf("ask-trend"), trend.indexOf("</figure>"));
  assert.equal((chart.match(/href="\/company\/reports\?view=business-summary"/g) ?? []).length, 4, "each bar links to its source");
});

test("follow-ups send the last three answered turns, without text read from scans", async () => {
  let call = 0;
  const seen: unknown[] = [];
  const { client } = fakeClient({
    ask: async (question, _context, history) => {
      seen.push(history);
      call += 1;
      return answer({ answer: `Answer ${call}`, memory: { tool: "profit_and_loss", args: { from_date: "2026-10-01" } },
        toolsUsed: question.includes("mention") ? ["search_document_text"] : ["profit_and_loss"] });
    },
  });
  const store = createAssistantStore(client, () => memoryStorage());
  store.mount("u1", "reports");
  await store.settled();
  store.open();
  for (const question of ["Profit in October?", "Find documents that mention cement", "Why?", "And September?", "Which customers?"]) {
    store.send(question);
    await store.settled();
  }
  assert.deepEqual(seen[0], [], "the first question has no history");
  const last = seen[4] as { question: string; answer: string; memory: unknown }[];
  assert.equal(last.length, 3);
  assert.deepEqual(last.map((turn) => turn.question), ["Find documents that mention cement", "Why?", "And September?"]);
  assert.equal(last[0].answer, "", "an answer built on document text is not sent back");
  assert.equal(last[2].answer, "Answer 4");
  assert.deepEqual(last[2].memory, { tool: "profit_and_loss", args: { from_date: "2026-10-01" } });
});

test("the status selector says busy, answered, refused, offline or error", async () => {
  assert.equal(assistantStatus({ availability: "off", turns: [] }), "unavailable");
  assert.equal(assistantStatus({ availability: "on", turns: [] }), "idle");
  const done = (patch: Partial<AssistantAnswer>) => [{ id: "t1", question: "q", context: {}, state: "done" as const, answer: answer(patch) }];
  assert.equal(assistantStatus({ availability: "on", turns: [{ id: "t1", question: "q", context: {}, state: "pending" }] }), "busy");
  assert.equal(assistantStatus({ availability: "on", turns: done({}) }), "answered");
  assert.equal(assistantStatus({ availability: "on", turns: done({ refused: true, kind: "refused" }) }), "refused");
  assert.equal(assistantStatus({ availability: "on", turns: done({ kind: "unknown" }) }), "refused");
  assert.equal(assistantStatus({ availability: "on", turns: done({ fallback: true }) }), "offline");
  assert.equal(assistantStatus({ availability: "on", turns: [{ id: "t1", question: "q", context: {}, state: "error", error: "x" }] }), "error");
});

test("the mock plays every answer kind in the contract's shape", async () => {
  mockTiming.scale = 0;
  assert.equal(normaliseAnswer(await mockAsk("hi", {}, "1")).capabilities.length, 4);
  assert.equal(normaliseAnswer(await mockAsk("What is a credit note?", {}, "1")).help?.source, "AccordAI guide");
  assert.equal(normaliseAnswer(await mockAsk("Forecast our sales", {}, "1")).closest.length, 3);
  assert.equal(normaliseAnswer(await mockAsk("Tell me a joke", {}, "1")).kind, "smalltalk");
  assert.equal(normaliseAnswer(await mockAsk("What is working capital?", {}, "1")).kind, "general");
  assert.equal(normaliseAnswer(await mockAsk("What is our current ratio?", {}, "1")).visual?.kind, "ratio");
  assert.equal(normaliseAnswer(await mockAsk("How much did we sell this month and which bills are due next week?", {}, "1")).sections?.length, 2);
  assert.equal(normaliseAnswer(await mockAsk("Show sales by customer this month", {}, "1")).visual?.kind, "ranking");
  assert.equal(normaliseAnswer(await mockAsk("Show cash in and out by month", {}, "1")).visual?.kind, "trend");
});

test("the empty panel offers the full list of what it can answer", () => {
  assert.match(source("features/common/assistant/assistant-panel.tsx"), /See everything I can answer/);
});

/* ---------- Ask v3: general guidance, ratios, several parts, full screen ---------- */

test("general guidance is labelled as not from the books, whatever label the server sent", () => {
  const parsed = normaliseAnswer({ kind: "general", answer: "Working capital is current assets minus current liabilities.",
    general: { label: "From your books!", source: "General accounting knowledge" }, facts: [], citations: [{ label: "General accounting knowledge (AI), not from your books", href: null }] });
  assert.equal(parsed.kind, "general");
  assert.deepEqual(parsed.general, { label: GENERAL_LABEL, source: "General accounting knowledge" });
  const html = renderToStaticMarkup(createElement(AnswerView, { answer: parsed }));
  assert.match(html, /General guidance, not from your books/);
  assert.match(html, /ask-general-label/);
  assert.doesNotMatch(html, /From your books!/);
  assert.match(html, /saw only your\s+question, never your books/);
});

test("a general answer's text is never markup", () => {
  const parsed = normaliseAnswer({ kind: "general", answer: "<img src=x onerror=alert(1)> **bold**", general: {} });
  const html = renderToStaticMarkup(createElement(AnswerView, { answer: parsed }));
  assert.doesNotMatch(html, /<img/);
  assert.match(html, /&lt;img/);
});

test("a ratio shows the server's result, its formula and the figures it used", () => {
  const parsed = normaliseAnswer({
    kind: "answer", answer: "Your current ratio is {{f3}}.",
    facts: [
      { id: "f1", label: "Current assets", value: "84210.40", unit: "MYR", href: "/workspace/reports" },
      { id: "f2", label: "Current liabilities", value: "45760.15", unit: "MYR", href: "/workspace/reports" },
      { id: "f3", label: "Current ratio", value: "1.84 : 1", unit: "ratio", href: "/workspace/reports" },
    ],
    visual: { kind: "ratio", title: "Current ratio", totalFactId: "f3", formula: "Current ratio = Current assets ÷ Current liabilities",
      items: [{ factId: "f1", label: "Current assets" }, { factId: "f2", label: "Current liabilities" }, { factId: "f3", label: "Current ratio" }] },
  });
  assert.equal(parsed.visual?.formula, "Current ratio = Current assets ÷ Current liabilities");
  assert.equal(formatFactValue({ value: "1.84 : 1", unit: "ratio" }), "1.84 : 1");
  assert.equal(formatFactValue({ value: "60.0%", unit: "ratio" }), "60.0%");
  const html = renderToStaticMarkup(createElement(AnswerView, { answer: parsed }));
  assert.match(html, /ask-ratio-formula/);
  assert.match(html, /Current ratio = Current assets ÷ Current liabilities/);
  assert.match(html, /RM 84,210.40/);
  assert.match(html, /Worked out by AccordAI from these figures, not by the AI model/);
});

test("a multi-part answer is drawn as numbered sections, each with its own figures only", () => {
  const parsed = normaliseAnswer({
    kind: "answer", answer: "Income is RM 10.00.\n\nWorking capital is ...",
    facts: [{ id: "f1", label: "Total income", value: "10.00", unit: "MYR", href: "/workspace/reports" }],
    sections: [
      { title: "How much did we sell", kind: "answer", text: "Income is {{f1}}.", factIds: ["f1", "f99"], visual: null },
      { title: "what does it mean?", kind: "general", text: "Working capital is what a business owns short term minus what it owes.", factIds: ["f1"] },
      { title: "", kind: "answer", text: "" },
    ],
  });
  assert.equal(parsed.sections?.length, 2);
  assert.deepEqual(parsed.sections?.[0].factIds, ["f1"]); // an unknown fact id is dropped
  assert.equal(parsed.sections?.[1].label, GENERAL_LABEL);
  const html = renderToStaticMarkup(createElement(AnswerView, { answer: parsed }));
  assert.equal((html.match(/class="ask-section /g) ?? []).length, 2);
  assert.match(html, /ask-section-num[^>]*>1</);
  assert.match(html, /How much did we sell/);
  assert.match(html, /General guidance, not from your books/);
  assert.match(html, /RM 10.00/);
});

test("sections are ignored on answers that are not from the books", () => {
  const parsed = normaliseAnswer({ kind: "help", answer: "A bill ...", sections: [{ title: "x", kind: "answer", text: "y" }] });
  assert.equal(parsed.sections, null);
});

test("full screen: Ctrl+Shift+F and the #ask deep link", () => {
  assert.equal(fullScreenKey({ key: "F", ctrlKey: true, shiftKey: true }), true);
  assert.equal(fullScreenKey({ key: "f", metaKey: true, shiftKey: true }), true);
  assert.equal(fullScreenKey({ key: "f", ctrlKey: true }), false);
  assert.equal(fullScreenKey({ key: "f", ctrlKey: true, shiftKey: true, altKey: true }), false);
  assert.equal(isAskHash("#ask"), true);
  assert.equal(isAskHash("#ask-full"), true);
  assert.equal(isAskHash("#asking"), false);
  assert.equal(isAskHash(""), false);
});

test("the full-screen chat keeps the conversation; closing returns to the panel next time", async () => {
  const { client } = fakeClient();
  const store = createAssistantStore(client, () => memoryStorage());
  store.mount("u1", "dashboard");
  await store.settled();
  assert.equal(store.setExpanded(true), true); // opens straight into full screen
  assert.equal(store.getState().open, true);
  assert.equal(store.getState().expanded, true);
  store.send("Which bills are due?");
  await store.settled();
  store.setExpanded(false);
  assert.equal(store.getState().open, true);
  assert.equal(store.getState().expanded, false);
  assert.equal(store.getState().turns.length, 1); // the same turns in both views
  store.setExpanded(true);
  store.close();
  assert.equal(store.getState().expanded, false);
  assert.equal(store.open({ fullScreen: true }), true);
  assert.equal(store.getState().expanded, true);
});

test("the panel has the full-screen button, the rail and Esc back to the panel", () => {
  const panel = source("features/common/assistant/assistant-panel.tsx");
  assert.match(panel, /aria-pressed=\{expanded\}/);
  assert.match(panel, /Open Ask AccordAI full screen/);
  assert.match(panel, /<AskRail /);
  assert.match(panel, /if \(assistantStore\.getState\(\)\.expanded\) assistantStore\.setExpanded\(false\);/);
  for (const topic of RAIL_TOPICS) assert.ok(topic.questions.length >= 2, topic.id);
});
