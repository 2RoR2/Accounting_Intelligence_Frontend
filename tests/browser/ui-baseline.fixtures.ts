/**
 * UI-01: the fake backend's answers for ui-baseline.spec.ts. Synthetic data only: a fictional company, fictional
 * people and addresses on example.test, fixed dates up to 15 December 2026 and fixed IDs, so every run draws the
 * same screen. The three groups follow the API's areas.
 */
import * as dashboards from "./ui-baseline.fixtures-dashboards";
import * as documents from "./ui-baseline.fixtures-documents";
import * as business from "./ui-baseline.fixtures-business";

export type Role = "ACCOUNTANT" | "LOCAL_ADMIN" | "SUPER_ADMIN";
/** One request to the fake backend; `role` is who is signed in (some lists differ for the Super Admin). */
export type ApiRequest = { method: string; path: string; query: URLSearchParams; body: unknown; role?: Role };

export const TENANT_ID = "11111111-1111-4111-8111-111111111111";

/** What GET /api/auth/me answers for each role. */
export const USERS: Record<Role, object> = {
  ACCOUNTANT: { id: "22222222-2222-4222-8222-222222222201", name: "Aina Rahman", email: "aina@synthetic-trading.example.test", role: "ACCOUNTANT", tenantId: TENANT_ID, tenantCode: "SYN", tenantName: "Synthetic Trading Sdn Bhd", status: "ACTIVE", mustChangePassword: false, lastLogin: "2026-12-15 08:55:00+00:00" },
  LOCAL_ADMIN: { id: "22222222-2222-4222-8222-222222222202", name: "Farid Ismail", email: "farid@synthetic-trading.example.test", role: "LOCAL_ADMIN", tenantId: TENANT_ID, tenantCode: "SYN", tenantName: "Synthetic Trading Sdn Bhd", status: "ACTIVE", mustChangePassword: false, lastLogin: "2026-12-15 08:50:00+00:00" },
  SUPER_ADMIN: { id: "22222222-2222-4222-8222-222222222203", name: "Platform Admin", email: "platform@accordai.example.test", role: "SUPER_ADMIN", tenantId: null, status: "ACTIVE", mustChangePassword: false, lastLogin: "2026-12-15 08:45:00+00:00" },
};

/** The answer to one request, or undefined when no group knows it (the spec then answers [] or {}). */
export function answer(request: ApiRequest): unknown {
  for (const group of [dashboards, documents, business]) {
    const reply = group.handle(request);
    if (reply !== undefined) return reply;
  }
  return undefined;
}
