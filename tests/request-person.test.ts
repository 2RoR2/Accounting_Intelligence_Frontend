/**
 * The "Request a person" form (RBAC-05): what the company admin's request sends, who may send it, and that the
 * backend's own refusals reach the screen. Synthetic addresses only.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { requestCompanyUser } from "../src/lib/api/user.service";
import { ApiError } from "../src/lib/api/client";
import { errorCode } from "../src/features/common/agents/supervision-logic";
import type { User } from "../src/types";

const person = (role: User["role"]) => ({ id: "person-1", role, tenantId: "company-1" }) as User;

async function sent(run: () => Promise<unknown>, reply: () => Response) {
  const previous = globalThis.fetch;
  const calls: { method: string; path: string; body: unknown }[] = [];
  globalThis.fetch = (async (url: RequestInfo | URL, init?: RequestInit) => {
    calls.push({ method: init?.method ?? "GET", path: String(url).replace(/^https?:\/\/[^/]+/, ""), body: JSON.parse(String(init?.body ?? "null")) });
    return reply();
  }) as typeof fetch;
  let failure: unknown;
  let answer: unknown;
  try { answer = await run(); } catch (error) { failure = error; } finally { globalThis.fetch = previous; }
  return { calls, failure, answer };
}

const ANSWER = { id: "request-1", requestedAt: "2026-12-23T01:00:00+00:00", expiresAt: "2026-12-24T01:00:00+00:00", email: "nurul@example.test", role: "LOCAL_ADMIN" };

for (const [role, wire] of [["LOCAL_ADMIN", "local_admin"], ["ACCOUNTANT", "accountant"]] as const) {
  test(`a request for ${wire} sends the address, the role and the reason once`, async () => {
    const { calls, answer } = await sent(
      () => requestCompanyUser(person("LOCAL_ADMIN"), " nurul@example.test ", role, " Cover for year end. "),
      () => Response.json(ANSWER, { status: 201 }),
    );
    assert.deepEqual(calls, [{ method: "POST", path: "/api/users/add-requests", body: { email: "nurul@example.test", role: wire, reason: "Cover for year end." } }]);
    assert.deepEqual(answer, ANSWER);
  });
}

test("only a company admin asks: nothing is sent for anyone else", async () => {
  for (const role of ["ACCOUNTANT", "SUPER_ADMIN"] as const) {
    const { calls, failure } = await sent(() => requestCompanyUser(person(role), "nurul@example.test", "ACCOUNTANT", "x"), () => Response.json(ANSWER));
    assert.deepEqual(calls, []);
    assert.ok(failure);
  }
});

test("a refusal keeps the backend's own words and reason code", async () => {
  for (const [status, code, message] of [
    [422, "REASON_REQUIRED", "Give a reason of up to 2,000 characters."],
    [422, "USER_REQUEST_INVALID", "Give an email address and a role."],
    [403, "STEP_UP_REQUIRED", "Enter a code from your authenticator app to make this change."],
  ] as const) {
    const { failure } = await sent(
      () => requestCompanyUser(person("LOCAL_ADMIN"), "nurul@example.test", "LOCAL_ADMIN", "x"),
      () => Response.json({ detail: { code, message } }, { status }),
    );
    assert.ok(failure instanceof ApiError);
    assert.equal(failure.message, message);
    assert.equal(errorCode(failure), code);
  }
});
