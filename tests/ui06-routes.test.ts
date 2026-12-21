/**
 * UI-06: the shell and page template must not change a URL. Route groups such as (public) or (users) are not part
 * of the path, so a page can move between them and keep its address; this test makes sure that every address
 * served on `features` before UI-06 (8075ce6) is still served, and that none was added by accident.
 * The browser side (tests/browser/ui06-roles.spec.ts) opens each address against a running build.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import { join } from "node:path";
import { isAllowedWorkspaceRoute } from "../src/lib/constants/routes";
import { ROUTES_ADDED_AFTER_UI06, ROUTES_BEFORE_UI06 } from "./ui06-route-list";

/** The address of each page.tsx under src/app: route groups "(name)" and private folders "_name" are not in it. */
function servedRoutes(dir = join(process.cwd(), "src", "app"), segments: string[] = []): string[] {
  const routes: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (entry.name.startsWith("_")) continue;
      routes.push(...servedRoutes(join(dir, entry.name), [...segments, entry.name]));
    } else if (/^page\.(tsx|ts|jsx|js)$/.test(entry.name)) {
      routes.push(`/${segments.filter((segment) => !/^\(.+\)$/.test(segment)).join("/")}`);
    }
  }
  return routes;
}

test("every page address from before UI-06 is still served, and no page was added by accident", () => {
  assert.equal(ROUTES_BEFORE_UI06.length, 80);
  // A later package adds its page to ROUTES_ADDED_AFTER_UI06 on purpose (FE-01: /company/agents).
  assert.deepEqual(servedRoutes().sort(), [...ROUTES_BEFORE_UI06, ...ROUTES_ADDED_AFTER_UI06].sort());
});

test("no two pages claim the same address (a page moved into a group must leave its old folder)", () => {
  const routes = servedRoutes();
  assert.equal(new Set(routes).size, routes.length);
});

test("the route check still lets each role open only its own area", () => {
  const areas = { SUPER_ADMIN: "admin", LOCAL_ADMIN: "company", ACCOUNTANT: "workspace" } as const;
  for (const [role, area] of Object.entries(areas)) {
    for (const other of Object.values(areas)) {
      const page = other === "admin" ? "tenants" : "documents";
      assert.equal(isAllowedWorkspaceRoute([other, page], role as keyof typeof areas), other === area, `${role} on /${other}/${page}`);
    }
  }
});
