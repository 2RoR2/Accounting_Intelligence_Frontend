"use client";
import { useEffect } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { BusinessSummaryPage } from "./business-summary";
import { FinancialReportView, MonthPack } from "./financial-reports";
import { StatementOfAccountReport } from "@/features/common/contacts/contact-statement";
import { LoadingState, PageHeader } from "@/components/common/ui";
import { ReportCatalog } from "./report-catalog";
import { ListReportPage } from "./list-report-view";
import {
  CATALOG, CORE_REPORTS, coreReportDates, isCoreReport, isListReport, isPackReport, legacyReportsQuery, type CoreReportKey,
} from "./report-pack-logic";
import { PackReportPage } from "./report-pack-view";

/**
 * Plan M8: Reports lists only what is built from posted books. Figures about reading accuracy and
 * speed live under Reports > Performance evaluation, not here.
 *
 * Audit 29 Nov (R2): there is one way into each report, the All reports catalog. The core reports that were the seven
 * tabs of "Financial reports" are catalog pages (`?view=profit-and-loss`, …) like the newer ones. Old links keep
 * working: `?tab=<report>` opens that report's page with its dates, and a bare `/reports` opens the catalog.
 */
export function AccountingReportsPage() {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const redirect = legacyReportsQuery(params);
  useEffect(() => {
    if (redirect) router.replace(`${pathname}?${redirect}`, { scroll: false });
  }, [redirect, pathname, router]);
  if (redirect) return <LoadingState variant="table" />;

  const view = params.get("view");
  if (view === "catalog") return <ReportCatalog />;
  if (view === "business-summary") return <BusinessSummaryPage />;
  if (view === "month-pack") {
    return <div className="dashboard-page reports-page">
      <PageHeader title="Monthly Accounting Pack" description="Download the Monthly Accounting Pack: posted figures for one accounting period."
        actions={<Link className="btn ghost" href={`${pathname}?view=catalog`}><ArrowLeft size={15} aria-hidden="true" /> All reports</Link>} />
      <MonthPack />
    </div>;
  }
  if (isCoreReport(view)) return <CoreReportPage key={params.toString()} report={view} />;
  if (isPackReport(view)) return <PackReportPage key={view} report={view} />;
  if (isListReport(view)) return <ListReportPage key={view} report={view} />;
  return <ReportCatalog />;
}

/** One core report on its own page, with the catalog's header and "All reports" link (was a tab of Financial reports). */
function CoreReportPage({ report }: { report: CoreReportKey }) {
  const params = useSearchParams();
  const pathname = usePathname();
  const { title } = CORE_REPORTS[report];
  const description = CATALOG.find((entry) => entry.key === report)?.description ?? "From posted books.";
  return <div className="dashboard-page reports-page rp-page">
    <PageHeader title={title} description={description}
      actions={<Link className="btn ghost" href={`${pathname}?view=catalog`}><ArrowLeft size={15} aria-hidden="true" /> All reports</Link>} />
    {report === "statement-of-account"
      ? <StatementOfAccountReport />
      : <FinancialReportView report={report} title={title} dates={coreReportDates(report, params)} />}
  </div>;
}
