/**
 * UI-06: the backend, faked inside the page from ui-baseline.fixtures.ts (synthetic data, no backend or database),
 * with the clock fixed at 15 December 2026, 09:30 in Kuala Lumpur, as in ui-baseline.spec.ts. Shared by
 * ui06-roles.spec.ts and ui06-shell.spec.ts.
 */
import type { Page } from "@playwright/test";
import { answer, USERS, type Role } from "./ui-baseline.fixtures";

export const NOW = new Date("2026-12-15T01:30:00Z");

export async function fakeBackend(page: Page, role: Role | null, ai: boolean, theme: "light" | "dark" = "light") {
  await page.clock.setFixedTime(NOW);
  // Only the top document: the quotation form's PDF preview is a sandboxed frame without storage.
  await page.addInitScript((value) => { if (window.top === window) window.localStorage.setItem("accordai-theme", value); }, theme);
  await page.route("**/api/**", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    const path = url.pathname.replace(/\/$/, "");
    if (path === "/api/auth/me") {
      return role ? route.fulfill({ json: USERS[role] }) : route.fulfill({ status: 401, json: { detail: "Not signed in." } });
    }
    // With the assistant off the backend refuses the AI pages, and the menu leaves them out.
    if (!ai && (path === "/api/inbox" || path.startsWith("/api/insights"))) return route.fulfill({ status: 403, json: { detail: "AI assist is off." } });
    let body: unknown = null;
    try { body = request.postDataJSON(); } catch { body = request.postData(); }
    const reply = answer({ method: request.method(), path, query: url.searchParams, body, role: role ?? undefined });
    if (reply && typeof reply === "object" && "__raw" in reply) {
      const raw = (reply as { __raw: { contentType: string; body: string | Buffer } }).__raw;
      return route.fulfill({ contentType: raw.contentType, body: raw.body });
    }
    return route.fulfill({ json: reply ?? (request.method() === "GET" ? [] : {}) });
  });
}
