"use client";

/**
 * The Super Admin's Dashboard (UI-09): what is waiting and what is stopped first, then the platform's counts and
 * its tenants. Each section loads on its own, so one that fails says so and the rest stay. A company's documents,
 * exceptions and processing figures are not here: the backend gives them only inside a support session, for one company,
 * and a total for one company must not pass for the platform's. The accountant's and local admin's dashboard is today/dashboard-page.tsx.
 */
import Link from "next/link";
import { ArrowRight, TriangleAlert } from "lucide-react";
import { useResource } from "@/features/common/hooks/use-resource";
import { AttentionList, AttentionRow, FigureRow, Section, SectionLink, SectionNote, SectionProblem, SURFACE } from "@/features/common/today/dashboard-parts";
import { holdScope, inForce } from "@/features/superadmin/platform-stop/model";
import { Badge, DataTable, PageHeader } from "@/components/common/ui";
import { getTenants, getCompanyRequests } from "@/lib/api/tenant.service";
import { getTenantUsers } from "@/lib/api/user.service";
import { getPlatformHolds } from "@/lib/api/platform-hold.service";
import { formatDate, formatLongDate } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { User } from "@/types";

type Resource<T> = { data?: T; error: string; loading: boolean; refresh: () => Promise<void> };

/** One source's state in words a cell can show: a figure that is not there never reads as nought. */
const cellText = <T,>(source: Resource<T>, read: (data: T) => string | number) =>
  (source.data !== undefined ? read(source.data) : source.error ? "Not available" : "…");

const retry = (...sources: Array<Resource<unknown>>) => () => sources.forEach((source) => { if (source.data === undefined) void source.refresh(); });
const failed = (...sources: Array<Resource<unknown>>) => sources.some((source) => source.data === undefined && !!source.error);
const waiting = (...sources: Array<Resource<unknown>>) => sources.some((source) => source.data === undefined && !source.error);

export function Dashboard({ user }: { user: User }) {
  const tenants = useResource(() => getTenants(user), `platform-tenants:${user.id}`);
  const users = useResource(() => getTenantUsers(user), `platform-users:${user.id}`);
  const requests = useResource(() => getCompanyRequests(user), `platform-requests:${user.id}`);
  const holds = useResource(() => getPlatformHolds(), `platform-holds:${user.id}`);

  const pending = (requests.data ?? []).filter((item) => item.status === "PENDING").length;
  const stops = inForce(holds.data ?? []);
  const activeUsers = (users.data ?? []).filter((item) => item.status === "ACTIVE" || item.status === "INVITED");
  const counts = [tenants, requests, users];

  return (
    <div data-slot="dashboard" className="grid min-w-0 gap-6">
      <PageHeader title="Platform overview" description={formatLongDate(new Date())} />

      <Section id="platform-attention-title" title="Attention needed" hint="Access requests that wait for your review.">
        {failed(requests) ? <div className={SURFACE}><SectionProblem message="The access requests could not be loaded." onRetry={retry(requests)} /></div>
          : waiting(requests) ? <div className={SURFACE}><SectionNote>Loading…</SectionNote></div>
            : pending ? (
              <AttentionList>
                <AttentionRow href="/admin/approvals" count={pending} title={pending === 1 ? "company is waiting for approval" : "companies are waiting for approval"}
                  detail="Review access requests and help new teams get started." />
              </AttentionList>
            ) : (
              <div className={cn(SURFACE, "flex flex-wrap items-center justify-between gap-3 px-4 py-4")}>
                <p className="m-0 text-base font-semibold text-ink">Nothing needs you today</p>
                <Link className="btn small" href="/admin/tenants">View all tenants</Link>
              </div>
            )}
      </Section>

      <Section id="platform-holds-title" title="Stops in force" hint="Agent work you have stopped, for one company or for all."
        actions={<SectionLink href="/admin/platform-stop">Open Platform Stop</SectionLink>}>
        <div className={SURFACE}>
          {failed(holds) ? <SectionProblem message="The platform stops could not be loaded." onRetry={retry(holds)} />
            : waiting(holds) ? <SectionNote>Loading…</SectionNote>
              : stops.length ? (
                <ul className="m-0 list-none divide-y divide-line p-0">
                  {stops.map((stop) => (
                    <li key={stop.id} data-slot="hold-row" className="px-4 py-3">
                      <p className="m-0 flex items-center gap-1.5 text-base font-semibold text-ink"><TriangleAlert size={15} aria-hidden className="text-warn" /> {holdScope(stop)}: stopped</p>
                      <p className="m-0 mt-0.5 text-sm wrap-anywhere text-ink">{stop.reason}</p>
                      <p className="m-0 mt-0.5 text-xs text-ink-muted">Placed {formatDate(stop.placedAt)}{stop.placedByName ? ` by ${stop.placedByName}` : ""}</p>
                    </li>
                  ))}
                </ul>
              ) : <SectionNote>No stop is in force.</SectionNote>}
        </div>
      </Section>

      {failed(...counts) ? <div className={SURFACE}><SectionProblem message="The platform counts could not be loaded." onRetry={retry(...counts)} /></div> : (
        <FigureRow label="Platform counts" figures={[
          { key: "tenants", label: "Active tenants", value: cellText(tenants, (rows) => rows.filter((item) => item.status === "ACTIVE").length) },
          { key: "requests", label: "Pending requests", value: cellText(requests, () => pending), basis: "awaiting your review" },
          { key: "users", label: "Total users", value: cellText(users, (rows) => rows.length) },
        ]} />
      )}

      <Section id="platform-tenants-title" title="Tenants" hint="Accounts in use, by company. Documents, exceptions and processing are shown for one company at a time, inside a support session."
        actions={<SectionLink href="/admin/tenants">View all tenants</SectionLink>}>
        <div className={SURFACE}>
          {failed(users) && !failed(tenants) && (
            <SectionProblem message="The number of accounts could not be loaded." onRetry={retry(users)} />
          )}
          {failed(tenants) ? <SectionProblem message="The tenants could not be loaded." onRetry={retry(tenants)} />
            : waiting(tenants) ? <SectionNote>Loading…</SectionNote>
              : (
                <DataTable
                  rows={tenants.data ?? []}
                  rowKey={(tenant) => tenant.id}
                  columns={[
                    { label: "Company", render: (tenant) => <Link className="text-link" href={`/admin/tenants/${tenant.id}`}>{tenant.name}</Link> },
                    { label: "Users / limit", align: "right", render: (tenant) => <span>{cellText(users, () => activeUsers.filter((item) => item.tenantId === tenant.id).length)} <span className="text-ink-muted">/ {tenant.accountLimit}</span></span> },
                    { label: "Status", render: (tenant) => <Badge>{tenant.status}</Badge> },
                    { label: "", render: (tenant) => <Link className="icon-btn" aria-label={`View ${tenant.name}`} href={`/admin/tenants/${tenant.id}`}><ArrowRight size={16} /></Link> },
                  ]}
                />
              )}
        </div>
      </Section>
    </div>
  );
}
