import { afterEach, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { ApiError, SUPPORT_SESSION_HEADER, api, get, post } from "../src/lib/api/client";
import { getRecordMetadata } from "../src/lib/api/record.service";
import {
  SUPPORT_EXPIRY_MARGIN_MS,
  endSupportSession,
  forgetSupportSession,
  getSupportSession,
  getSupportState,
  isSupportRefusal,
  parseServerTime,
  sessionEndsAt,
  setSupportScreen,
  startSupportSession,
  supportDialogCause,
  supportScreenTenant,
  supportSessionHeader,
} from "../src/lib/api/support.service";
import type { User } from "../src/types";

// FIX-01. Synthetic IDs and companies only.
const superAdmin = { id: "synthetic-super-admin", role: "SUPER_ADMIN" } as User;
const localAdmin = { id: "synthetic-local-admin", role: "LOCAL_ADMIN" } as User;
const COMPANY_A = "11111111-1111-4111-8111-111111111111";
const COMPANY_B = "22222222-2222-4222-8222-222222222222";
const SESSION_ID = "33333333-3333-4333-8333-333333333333";

type Call = { url: string; method: string; headers: Headers; body: unknown };
const realFetch = globalThis.fetch;
/** Records every request; `answer` decides the response. */
function serve(answer: (call: Call) => Response) {
  const calls: Call[] = [];
  globalThis.fetch = async (input, init) => {
    const call = {
      url: String(input),
      method: (init?.method ?? "GET").toUpperCase(),
      headers: new Headers(init?.headers),
      body: typeof init?.body === "string" ? JSON.parse(init.body) : undefined,
    };
    calls.push(call);
    return answer(call);
  };
  return calls;
}
const granted = (tenantId = COMPANY_A) => Response.json({
  id: SESSION_ID, tenantId, tenantCode: "SYN", tenantName: "Synthetic Trading Sdn Bhd", reason: "Synthetic check",
  permission: "READ_ONLY", grantedAt: "2026-12-18 10:00:00.123456+00:00",
  expiresAt: "2026-12-18 10:15:00.123456+00:00", status: "active",
}, { status: 201 });
const refusal = (code: string) => Response.json({ detail: { code, message: "A valid tenant-bound support session is required." } }, { status: 403 });

afterEach(() => {
  forgetSupportSession(); // also clears the expiry timer, so the test process can end
  setSupportScreen(null);
  globalThis.fetch = realFetch;
});

async function openFor(tenantId = COMPANY_A) {
  serve(() => granted(tenantId));
  return startSupportSession(superAdmin, { tenantId, reason: "  Synthetic check  ", durationMinutes: 15 });
}

test("a Super Admin opens a session with a reason, and the request matches the backend's contract", async () => {
  const calls = serve(() => granted());
  const session = await startSupportSession(superAdmin, { tenantId: COMPANY_A, reason: "  Synthetic check  ", durationMinutes: 15 });
  assert.equal(calls.length, 1);
  assert.match(calls[0].url, /\/api\/support-sessions$/);
  assert.equal(calls[0].method, "POST");
  assert.equal(calls[0].headers.get("X-Requested-With"), "AccountingIntelligence");
  assert.deepEqual(calls[0].body, { tenantId: COMPANY_A, reason: "Synthetic check", durationMinutes: 15 });
  assert.equal(session.id, SESSION_ID);
  assert.equal(session.tenantName, "Synthetic Trading Sdn Bhd");
  assert.equal(getSupportSession()?.id, SESSION_ID);
});

test("only a Super Admin can open one, with a reason of 3 characters or more and 15 or 30 minutes", async () => {
  const calls = serve(() => granted());
  await assert.rejects(startSupportSession(localAdmin, { tenantId: COMPANY_A, reason: "Synthetic", durationMinutes: 15 }), /not available for your role/);
  await assert.rejects(startSupportSession(superAdmin, { tenantId: COMPANY_A, reason: " ab ", durationMinutes: 15 }), /at least 3 characters/);
  await assert.rejects(startSupportSession(superAdmin, { tenantId: COMPANY_A, reason: "x".repeat(4001), durationMinutes: 15 }), /under 4,000/);
  await assert.rejects(startSupportSession(superAdmin, { tenantId: COMPANY_A, reason: "Synthetic", durationMinutes: 45 }), /15 or 30 minutes/);
  await assert.rejects(startSupportSession(superAdmin, { tenantId: " ", reason: "Synthetic", durationMinutes: 15 }), /Choose a company/);
  assert.equal(calls.length, 0, "nothing is sent when the input is refused here");
  assert.equal(getSupportSession(), null);
});

test("no request carries the header without a session, and a caller cannot add one", async () => {
  setSupportScreen(COMPANY_A);
  const calls = serve(() => Response.json([]));
  await get("/api/documents");
  await api("/api/documents", { headers: { [SUPPORT_SESSION_HEADER]: SESSION_ID } });
  assert.equal(calls.length, 2);
  for (const call of calls) assert.equal(call.headers.has(SUPPORT_SESSION_HEADER), false);
});

test("the header goes only to the session company's screens while the session is open", async () => {
  await openFor(COMPANY_A);
  const calls = serve(() => Response.json([]));
  setSupportScreen(COMPANY_A);
  await get("/api/documents");
  setSupportScreen(null); // a platform screen, such as the dashboard
  await get("/api/documents");
  setSupportScreen(COMPANY_B); // another company's page
  await get("/api/documents");
  assert.deepEqual(calls.map((call) => call.headers.get(SUPPORT_SESSION_HEADER)), [SESSION_ID, null, null]);
});

test("ending the session removes the header at once and tells the server", async () => {
  await openFor(COMPANY_A);
  setSupportScreen(COMPANY_A);
  const calls = serve((call) => call.method === "DELETE" ? Response.json({ id: SESSION_ID, status: "REVOKED" }) : Response.json([]));
  await endSupportSession(superAdmin);
  assert.equal(getSupportSession(), null);
  assert.equal(getSupportState().lastEnded?.reason, "user");
  assert.match(calls[0].url, new RegExp(`/api/support-sessions/${SESSION_ID}$`));
  assert.equal(calls[0].method, "DELETE");
  assert.equal(calls[0].headers.has(SUPPORT_SESSION_HEADER), false, "the revoke itself does not need the header");
  await get("/api/documents");
  assert.equal(calls[1].headers.has(SUPPORT_SESSION_HEADER), false);
});

test("a session the server already ended is fine to end; a failed revoke is reported and the header still stops", async () => {
  await openFor();
  serve(() => Response.json({ detail: "Active support session not found." }, { status: 404 }));
  await endSupportSession(superAdmin);
  assert.equal(getSupportSession(), null);
  await openFor();
  serve(() => Response.json({ detail: "Service unavailable" }, { status: 503 }));
  await assert.rejects(endSupportSession(superAdmin), /ended on this screen, but the server did not confirm it/);
  assert.equal(getSupportSession(), null);
  assert.equal(supportSessionHeader(), null);
});

test("expiry: the length comes from the server's two times, counted on this clock, minus a margin", async () => {
  const fifteen = sessionEndsAt({ grantedAt: "2026-12-18 10:00:00.123456+00:00", expiresAt: "2026-12-18 10:15:00.123456+00:00" }, 15, 1_000);
  assert.equal(fifteen, 1_000 + 15 * 60_000 - SUPPORT_EXPIRY_MARGIN_MS);
  // Unreadable times fall back to the minutes that were asked for.
  assert.equal(sessionEndsAt({ grantedAt: "later", expiresAt: undefined }, 30, 0), 30 * 60_000 - SUPPORT_EXPIRY_MARGIN_MS);
  assert.equal(parseServerTime("2026-12-18 10:00:00.123456+00:00"), Date.parse("2026-12-18T10:00:00.123Z"));
  assert.equal(parseServerTime("2026-12-18T10:00:00+08"), Date.parse("2026-12-18T02:00:00Z"));
  assert.ok(Number.isNaN(parseServerTime("not a time")));

  const session = await openFor(COMPANY_A);
  setSupportScreen(COMPANY_A);
  assert.equal(supportSessionHeader(session.endsAt - 1), SESSION_ID);
  assert.equal(supportSessionHeader(session.endsAt), null, "no header from the end time on");
  assert.equal(getSupportSession(), null);
  assert.equal(getSupportState().lastEnded?.reason, "expired");
  assert.equal(supportDialogCause(getSupportState().lastEnded), "expired");
});

test("a SUPPORT_SESSION_REQUIRED refusal is counted for the screen; SUPPORT_SESSION_INVALID also drops the session", async () => {
  const before = getSupportState().refusals;
  serve(() => refusal("SUPPORT_SESSION_REQUIRED"));
  await assert.rejects(get("/api/records/metadata"), (error) => isSupportRefusal(error) && (error as ApiError).details?.code === "SUPPORT_SESSION_REQUIRED");
  assert.equal(getSupportState().refusals, before + 1);

  await openFor(COMPANY_A);
  setSupportScreen(COMPANY_A);
  serve(() => refusal("SUPPORT_SESSION_INVALID"));
  await assert.rejects(get("/api/documents"), isSupportRefusal);
  assert.equal(getSupportSession(), null);
  assert.equal(getSupportState().refusals, before + 2);
  assert.equal(supportDialogCause(getSupportState().lastEnded), "invalid");

  serve(() => Response.json({ detail: { code: "SUPPORT_READ_ONLY", message: "Super Admin support mode is read-only." } }, { status: 403 }));
  await assert.rejects(post("/api/documents/x/review"), (error) => !isSupportRefusal(error));
  assert.equal(getSupportState().refusals, before + 2, "a read-only refusal is not a missing session");
});

test("signing in or out forgets the session before that request leaves", async () => {
  for (const path of ["/api/auth/logout", "/api/auth/login", "/api/auth/verify-mfa"]) {
    await openFor(COMPANY_A);
    setSupportScreen(COMPANY_A);
    const calls = serve(() => Response.json({}));
    await post(path, {});
    assert.equal(calls[0].headers.has(SUPPORT_SESSION_HEADER), false, path);
    assert.equal(getSupportSession(), null, path);
    assert.equal(getSupportState().lastEnded?.reason, "signout");
  }
});

test("opening a session for another company ends the first one", async () => {
  await openFor(COMPANY_A);
  const calls = serve((call) => call.method === "DELETE" ? Response.json({ id: SESSION_ID, status: "REVOKED" }) : granted(COMPANY_B));
  await startSupportSession(superAdmin, { tenantId: COMPANY_B, reason: "Synthetic check", durationMinutes: 30 });
  assert.deepEqual(calls.map((call) => call.method), ["DELETE", "POST"]);
  assert.equal(getSupportSession()?.tenantId, COMPANY_B);
});

test("record metadata asks only for the session's company", async () => {
  await openFor(COMPANY_A);
  setSupportScreen(COMPANY_A);
  const calls = serve(() => Response.json([]));
  await getRecordMetadata(superAdmin);
  await getRecordMetadata(superAdmin, COMPANY_A);
  assert.deepEqual(calls.map((call) => new URL(call.url).searchParams.get("tenant_id")), [COMPANY_A, COMPANY_A]);
  const before = getSupportState().refusals;
  await assert.rejects(getRecordMetadata(superAdmin, COMPANY_B), (error) => isSupportRefusal(error) && /support session is for Synthetic Trading/.test((error as Error).message));
  assert.equal(calls.length, 2, "another company's records are not requested");
  assert.equal(getSupportState().refusals, before + 1);
});

test("the route decides which company's screen is on view", () => {
  assert.equal(supportScreenTenant(["admin", "tenants", COMPANY_A], null), COMPANY_A);
  assert.equal(supportScreenTenant(["admin", "records", COMPANY_A], COMPANY_B), COMPANY_A);
  assert.equal(supportScreenTenant(["admin", "records"], COMPANY_B), COMPANY_B);
  assert.equal(supportScreenTenant(["admin", "records"], null), null);
  for (const page of ["processing", "performance", "reports", "audit"]) {
    assert.equal(supportScreenTenant(["admin", page], COMPANY_A), COMPANY_A, page);
    assert.equal(supportScreenTenant(["admin", page], null), null, page);
    assert.equal(supportScreenTenant(["company", page], COMPANY_A), null, `company ${page}`);
  }
  for (const page of ["dashboard", "tenants", "users", "approvals", "platform-stop"]) {
    assert.equal(supportScreenTenant(["admin", page], COMPANY_A), null, page);
  }
  assert.equal(supportScreenTenant(["company", "records", COMPANY_A], COMPANY_A), null);
});

test("the session ID lives in memory only", () => {
  for (const file of ["src/lib/api/support.service.ts", "src/features/superadmin/support/support-session.tsx"]) {
    const source = readFileSync(file, "utf8");
    assert.doesNotMatch(source, /localStorage|sessionStorage|document\.cookie|indexedDB|searchParams|history\.(push|replace)State/, file);
  }
});
