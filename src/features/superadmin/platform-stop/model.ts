import type { CompanyLanes, LaneCounts, PlatformHold } from "@/lib/api/platform-hold.service";

/** One company on the platform stop screen: its holds in force and its lane counts (undefined: not loaded, or a suspended company, which the backend leaves out). */
export interface CompanyRow {
  id: string;
  name: string;
  suspended: boolean;
  own?: PlatformHold;
  all?: PlatformHold;
  held: boolean;
  lanes?: LaneCounts;
}

export const inForce = (holds: PlatformHold[]) => holds.filter((hold) => hold.inForce);
export const lifted = (holds: PlatformHold[]) => holds.filter((hold) => !hold.inForce);
export const allCompaniesHold = (holds: PlatformHold[]) => holds.find((hold) => hold.inForce && hold.scope === "all");
export const holdScope = (hold: PlatformHold) => (hold.scope === "all" ? "Every company" : hold.companyName ?? "One company");

/** Companies with their stop and lane counts, held ones first, then by name. */
export function companyRows(
  tenants: { id: string; name: string; status: string }[], holds: PlatformHold[], lanes: CompanyLanes[] = [],
): CompanyRow[] {
  const all = allCompaniesHold(holds);
  const counts = new Map(lanes.map((item) => [item.tenantId, item]));
  return tenants.map((tenant) => {
    const own = holds.find((hold) => hold.inForce && hold.tenantId === tenant.id);
    return {
      id: tenant.id, name: tenant.name, suspended: tenant.status !== "ACTIVE", own, all,
      held: Boolean(own || all), lanes: counts.get(tenant.id)?.lanes,
    };
  }).sort((a, b) => Number(b.held) - Number(a.held) || a.name.localeCompare(b.name));
}

/** The lanes a stop holds: those the company set to shadow or live. A lane that is off does nothing to hold. */
export const heldLanes = (row: CompanyRow) => (row.held && row.lanes ? row.lanes.shadow + row.lanes.live : 0);

/** The company has no lane at all: three zeros from the backend. */
export const noLanes = (row: CompanyRow) => Boolean(row.lanes && row.lanes.off + row.lanes.shadow + row.lanes.live === 0);

/** A hold just placed or lifted, put into the list at once, so the screen is right even if the next refresh fails. */
export const withHold = (holds: PlatformHold[], hold: PlatformHold) =>
  holds.some((item) => item.id === hold.id)
    // The write's own answer has no names, so the ones already on screen stay.
    ? holds.map((item) => (item.id === hold.id
      ? { ...item, ...hold, companyName: hold.companyName ?? item.companyName, placedByName: hold.placedByName ?? item.placedByName }
      : item))
    : [hold, ...holds];
