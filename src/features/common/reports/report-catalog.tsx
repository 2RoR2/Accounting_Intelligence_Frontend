"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ArrowRight, BookOpenCheck, CalendarCheck, Landmark, Receipt, ShoppingCart, TrendingUp } from "lucide-react";
import { PageHeader } from "@/components/common/ui";
import { CATALOG, catalogGroups, type CatalogGroupKey } from "./report-pack-logic";
import "@/styles/report-pack.css";

const icons: Record<CatalogGroupKey, typeof TrendingUp> = {
  statements: BookOpenCheck,
  sales: TrendingUp,
  purchases: ShoppingCart,
  cash: Landmark,
  tax: Receipt,
  "month-end": CalendarCheck,
};

/** Every report, grouped the way accountants look for them, so the breadth of the Reports area is visible. */
export function ReportCatalog() {
  const pathname = usePathname();
  return <div className="dashboard-page reports-page rp-page">
    <PageHeader title="All reports" description={`${CATALOG.length} reports from posted books. Each one shows how its totals tie out.`} />
    <div className="rp-catalog">
      {catalogGroups().map((group) => {
        const Icon = icons[group.key];
        return <section key={group.key} className="rp-group" aria-labelledby={`rp-group-${group.key}`}>
          <header>
            <span className="rp-group-icon" aria-hidden="true"><Icon size={18} /></span>
            <div>
              <h2 id={`rp-group-${group.key}`}>{group.title}</h2>
              <p>{group.description}</p>
            </div>
          </header>
          <ul>
            {group.entries.map((entry) => <li key={entry.key}>
              <Link className="rp-card" href={`${pathname}?${entry.query}`}>
                <span className="rp-card-title">{entry.title}{entry.isNew && <span className="rp-new">New</span>}</span>
                <span className="rp-card-text">{entry.description}</span>
                <ArrowRight className="rp-card-go" size={16} aria-hidden="true" />
              </Link>
            </li>)}
          </ul>
        </section>;
      })}
    </div>
  </div>;
}
