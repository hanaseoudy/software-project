import { Flag } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { SessionRecovery } from "@/components/auth";
import { EmptyState, ErrorState } from "@/components/feedback";
import { Pagination, parsePageParam } from "@/components/pagination";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { isApiError, isUnauthorized } from "@/lib/api";
import { serverFetch } from "@/lib/api/server";

import { ReportActions } from "./report-actions";
import {
  contentLink,
  formatReportedOn,
  reportsApiPath,
  reportsHref,
  TYPE_LABEL,
  type ReportItem,
  type ReportsPage,
} from "./report-types";

// GEN-10 (GEN-09, GEN-03, GEN-05): /admin/system/reports, admins only (the admin/system layout's
// RouteGuard; the backend checks the role too). PDF §9 admin dashboards: Dynamic SSR, with client row
// actions. The queue of open reports, oldest first, 10 per page. ApiError is never re-thrown.
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Reports",
};

type SearchParams = Record<string, string | string[] | undefined>;

export default async function ReportsPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const params = await searchParams;
  const page = parsePageParam(params.page);

  let data: ReportsPage;
  try {
    data = await serverFetch<ReportsPage>(reportsApiPath(page));
  } catch (error) {
    if (isUnauthorized(error)) return <SessionRecovery />;
    return (
      <Shell>
        <ErrorState
          title="We couldn't load the reports"
          message={isApiError(error) ? error.message : "Something went wrong. Please try again."}
          backHref={reportsHref(page)}
          backLabel="Try again"
        />
      </Shell>
    );
  }

  return (
    <Shell>
      {data.items.length === 0 ? (
        <EmptyState
          icon={Flag}
          title={data.total > 0 ? "No reports on this page" : "No open reports"}
          message={
            data.total > 0
              ? "Go back to the first page to see the open reports."
              : "Reports appear here when users report a post, comment, review or itinerary."
          }
          action={
            data.total > 0 ? (
              <Link href={reportsHref(1)} className={buttonVariants({ variant: "secondary" })}>
                Go to the first page
              </Link>
            ) : undefined
          }
        />
      ) : (
        <>
          <p aria-live="polite">{data.total === 1 ? "1 open report" : `${data.total} open reports`}</p>
          <ul className="flex flex-col gap-4" aria-label="Open reports">
            {data.items.map((report) => (
              <ReportCard key={report.id} report={report} />
            ))}
          </ul>
        </>
      )}

      <Pagination
        page={data.page}
        totalPages={data.totalPages}
        label="Report pages"
        getPageHref={(p) => reportsHref(p)}
      />
    </Shell>
  );
}

function ReportCard({ report }: { report: ReportItem }) {
  const link = contentLink(report);
  return (
    <li className="flex flex-col gap-3 rounded-base border-2 border-border bg-secondary-background p-4 shadow-shadow">
      <div className="flex flex-wrap items-center gap-2">
        <Badge className="bg-mustard text-foreground">{TYPE_LABEL[report.contentType]}</Badge>
        <h2 className="font-heading text-base [overflow-wrap:anywhere]">
          {report.contentPreview ?? <span className="italic">This content was already deleted</span>}
        </h2>
      </div>
      <dl className="grid gap-x-4 gap-y-1 text-sm sm:grid-cols-[auto_1fr]">
        <dt className="font-heading">Reason</dt>
        <dd className="[overflow-wrap:anywhere] whitespace-pre-line">{report.reason}</dd>
        <dt className="font-heading">Reported by</dt>
        <dd>{report.reporter.name}</dd>
        <dt className="font-heading">Reported on</dt>
        <dd>
          <time dateTime={report.createdAt}>{formatReportedOn(report.createdAt)}</time>
        </dd>
      </dl>
      <div className="flex flex-wrap items-center justify-between gap-3">
        {link ? (
          <Link href={link.href} className="text-sm font-heading underline underline-offset-2">
            {link.label}
          </Link>
        ) : (
          <span />
        )}
        <ReportActions report={report} />
      </div>
    </li>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-4 py-10">
      <header className="flex flex-col gap-2">
        <Link href="/admin/system" className="w-fit text-sm font-heading underline underline-offset-2">
          ← Admin home
        </Link>
        <h1 className="text-3xl sm:text-4xl">Reports</h1>
        <p>
          Content that users reported, oldest first. Dismiss a report to keep the content, or hide or delete the
          content. Hiding or deleting also resolves the other open reports about it.
        </p>
      </header>
      {children}
    </main>
  );
}
