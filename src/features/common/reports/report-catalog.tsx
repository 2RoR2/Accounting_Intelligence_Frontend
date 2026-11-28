"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  ArrowRight, BookOpenCheck, CalendarCheck, Clock3, Landmark, Receipt, ShoppingCart, Star, TrendingUp,
} from "lucide-react";
import { PageHeader } from "@/components/common/ui";
import { useAssistantAvailable } from "@/features/common/assistant";
import {
  catalogFor, catalogGroups, catalogHref, FAVOURITES_KEY, parseFavourites, toggleFavourite,
  type CatalogEntry, type CatalogGroupKey,
} from "./report-pack-logic";
import "@/styles/report-pack.css";

const icons: Record<CatalogGroupKey | "starred", typeof TrendingUp> = {
  starred: Star,
  financial: BookOpenCheck,
  ageing: Clock3,
  sales: TrendingUp,
  purchases: ShoppingCart,
  cash: Landmark,
  tax: Receipt,
  "month-end": CalendarCheck,
};

/** Starred reports, kept in this browser (localStorage); nothing breaks when storage is blocked. */
function useFavourites() {
  const [favourites, setFavourites] = useState<string[]>([]);
  useEffect(() => {
    try {
      setFavourites(parseFavourites(window.localStorage.getItem(FAVOURITES_KEY)));
    } catch {
      setFavourites([]);
    }
  }, []);
  function toggle(key: string) {
    setFavourites((current) => {
      const next = toggleFavourite(current, key);
      try {
        window.localStorage.setItem(FAVOURITES_KEY, JSON.stringify(next));
      } catch {
        // Storage blocked: the star still works for this visit.
      }
      return next;
    });
  }
  return { favourites, toggle };
}

function Card({ entry, href, starred, onStar }: { entry: CatalogEntry; href: string; starred: boolean; onStar: () => void }) {
  return <li className="rp-card-item">
    <Link className="rp-card" href={href}>
      <span className="rp-card-title">{entry.title}{entry.isNew && <span className="rp-new">New</span>}</span>
      <span className="rp-card-text">{entry.description}</span>
      <ArrowRight className="rp-card-go" size={16} aria-hidden="true" />
    </Link>
    <button type="button" className={`rp-star${starred ? " on" : ""}`} aria-pressed={starred}
      aria-label={starred ? `Unstar ${entry.title}` : `Star ${entry.title}`} title={starred ? "Starred" : "Star this report"} onClick={onStar}>
      <Star size={16} aria-hidden="true" fill={starred ? "currentColor" : "none"} />
    </button>
  </li>;
}

/** Every report, grouped the way accountants look for them, so the breadth of the Reports area is visible. */
export function ReportCatalog() {
  const pathname = usePathname();
  const aiOn = useAssistantAvailable();
  const { favourites, toggle } = useFavourites();
  const entries = catalogFor(aiOn);
  const starred = favourites.map((key) => entries.find((entry) => entry.key === key)).filter((entry): entry is CatalogEntry => Boolean(entry));
  const groups = [
    ...(starred.length ? [{ key: "starred" as const, title: "Starred", description: "Your starred reports, kept in this browser.", entries: starred }] : []),
    ...catalogGroups(entries),
  ];

  return <div className="dashboard-page reports-page rp-page">
    <PageHeader title="All reports" description={`${entries.length} reports from your books. Each one says what it counts and shows how its totals tie out. Star the ones you use most.`} />
    <div className="rp-catalog">
      {groups.map((group) => {
        const Icon = icons[group.key];
        return <section key={group.key} className={`rp-group${group.key === "starred" ? " rp-group-starred" : ""}`} aria-labelledby={`rp-group-${group.key}`}>
          <header>
            <span className="rp-group-icon" aria-hidden="true"><Icon size={18} /></span>
            <div>
              <h2 id={`rp-group-${group.key}`}>{group.title} <span className="rp-count">{group.entries.length}</span></h2>
              <p>{group.description}</p>
            </div>
          </header>
          <ul>
            {group.entries.map((entry) => <Card key={entry.key} entry={entry} href={catalogHref(entry, pathname)}
              starred={favourites.includes(entry.key)} onStar={() => toggle(entry.key)} />)}
          </ul>
        </section>;
      })}
    </div>
  </div>;
}
