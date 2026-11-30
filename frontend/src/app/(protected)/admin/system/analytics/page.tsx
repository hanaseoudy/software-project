import { BarChart3 } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { SessionRecovery } from "@/components/auth";
import { EmptyState, ErrorState } from "@/components/feedback";
import { Pagination, pageHref, parsePageParam } from "@/components/pagination";
import { buttonVariants } from "@/components/ui/button";
import { isApiError, isUnauthorized, type FieldErrors } from "@/lib/api";
import { serverFetch } from "@/lib/api/server";
import { formatMoney } from "@/lib/format";
import { cn } from "@/lib/utils";

import { AnalyticsFilters } from "./analytics-filters";
import {
  ANALYTICS_PATH,
  analyticsPath,
  filtersHref,
  periodText,
  readFilters,
  type ProviderAnalytics,
  type ProviderRow,
  type SearchParams,
} from "./analytics-query";

// BON-01 (optional bonus, PDF §12 "administrator analytics"): bookings and revenue per
// provider (airline or hotel) over a period, highest revenue first, 10 per page (GEN-05),
// with a totals summary. Admin only: the admin layout's RouteGuard and the backend's
// RolesGuard. PDF §9 admin dashboards: Dynamic SSR, so the data is loaded on the server
// for the filters in the URL. Errors follow frontend/README.md: no re-throw.
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Provider analytics",
};

const TYPE_LABEL: Record<ProviderRow["type"], string> = { airline: "Airline", hotel: "Hotel" };

export default async function ProviderAnalyticsPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const params = await searchParams;
  const filters = readFilters(params);
  const page = parsePageParam(params.page);
  // A new filter in the URL starts the form from it (also after "Clear filters").
  const filtersKey = filtersHref(filters);

  let data: ProviderAnalytics;
  try {
    data = await serverFetch<ProviderAnalytics>(analyticsPath(filters, page));
  } catch (error) {
    if (isUnauthorized(error)) return <SessionRecovery />;
    if (isApiError(error) && error.status === 400) {
      // invalid filters in the URL: show them with the backend's message(s)
      const fieldErrors: FieldErrors = Object.keys(error.fieldErrors).length
        ? error.fieldErrors
        : { to: [error.message] };
      return (
        <Shell>
          <AnalyticsFilters key={filtersKey} initial={filters} errors={fieldErrors} />
        </Shell>
      );
    }
    return (
      <Shell>
        <AnalyticsFilters key={filtersKey} initial={filters} />
        <ErrorState
          title="We couldn't load the analytics"
          message={isApiError(error) ? error.message : "Something went wrong. Please try again."}
          backHref={pageHref(ANALYTICS_PATH, params, page)}
          backLabel="Try again"
        />
      </Shell>
    );
  }

  const hasFilters = !!(filters.type || filters.from || filters.to);
  const firstRank = (data.page - 1) * data.pageSize;

  return (
    <Shell>
      <AnalyticsFilters key={filtersKey} initial={filters} />

      <section aria-labelledby="summary-heading" className="flex flex-col gap-3">
        <h2 id="summary-heading" className="text-xl">
          Totals · {periodText(data.period?.from, data.period?.to)}
          {filters.type ? ` · ${filters.type === "flight" ? "airlines" : "hotels"} only` : ""}
        </h2>
        <dl className="grid gap-3 sm:grid-cols-3">
          <SummaryCard label="Bookings" value={String(data.summary.bookings)} />
          <SummaryCard label="Revenue" value={formatMoney(data.summary.revenue, data.currency)} highlight />
          <SummaryCard label="Cancelled bookings" value={String(data.summary.cancelled)} />
        </dl>
        <p className="text-sm">
          Bookings and revenue count confirmed and completed bookings. Cancelled bookings are counted separately and
          are not revenue.
        </p>
      </section>

      <section aria-labelledby="providers-heading" className="flex flex-col gap-3">
        <h2 id="providers-heading" className="text-xl">
          Providers by revenue
        </h2>
        {data.items.length === 0 ? (
          data.total > 0 ? (
            <EmptyState
              headingLevel={3}
              title="This page is empty"
              message={`There ${data.totalPages === 1 ? "is 1 page" : `are ${data.totalPages} pages`} of providers.`}
              action={
                <Link href={filtersHref(filters)} className={buttonVariants()}>
                  Go to the first page
                </Link>
              }
            />
          ) : (
            <EmptyState
              headingLevel={3}
              variant={hasFilters ? "search" : "list"}
              icon={BarChart3}
              title="No bookings to show"
              message={
                hasFilters
                  ? "No provider has bookings for these filters. Try another period or provider type."
                  : "No provider has bookings yet."
              }
            />
          )
        ) : (
          <>
            <p className="text-sm sm:hidden">Swipe the table sideways to see every column.</p>
            <div className="overflow-x-auto rounded-base border-2 border-border shadow-shadow">
              <table className="w-full min-w-[40rem] border-collapse bg-background text-left text-sm">
                <caption className="sr-only">
                  Bookings and revenue per provider, highest revenue first, page {data.page} of {data.totalPages}
                </caption>
                <thead className="bg-secondary-background font-heading">
                  <tr>
                    <th scope="col" className="p-3">#</th>
                    <th scope="col" className="p-3">Provider</th>
                    <th scope="col" className="p-3">Type</th>
                    <th scope="col" className="p-3 text-right">Bookings</th>
                    <th scope="col" className="p-3 text-right">Cancelled</th>
                    <th scope="col" className="p-3 text-right">Revenue</th>
                    <th scope="col" className="p-3 text-right">Average booking</th>
                  </tr>
                </thead>
                <tbody>
                  {data.items.map((row, index) => (
                    <tr key={`${row.type}-${row.id}`} className="border-t-2 border-border">
                      <td className="p-3">{firstRank + index + 1}</td>
                      <th scope="row" className="p-3 font-heading [overflow-wrap:anywhere]">
                        {row.name ?? "Unknown provider"}
                      </th>
                      <td className="p-3">{TYPE_LABEL[row.type] ?? row.type}</td>
                      <td className="p-3 text-right tabular-nums">{row.bookings}</td>
                      <td className="p-3 text-right tabular-nums">{row.cancelled}</td>
                      <td className="p-3 text-right font-heading tabular-nums">{formatMoney(row.revenue, data.currency)}</td>
                      <td className="p-3 text-right tabular-nums">{formatMoney(row.averageBookingValue, data.currency)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination
              page={data.page}
              totalPages={data.totalPages}
              getPageHref={(p) => pageHref(ANALYTICS_PATH, params, p)}
            />
          </>
        )}
      </section>
    </Shell>
  );
}

function SummaryCard({ label, value, highlight = false }: { label: string; value: string; highlight?: boolean }) {
  return (
    <div
      className={cn(
        "flex flex-col gap-1 rounded-base border-2 border-border p-4 text-foreground shadow-shadow",
        highlight ? "bg-mustard" : "bg-secondary-background",
      )}
    >
      <dt className="text-sm font-heading">{label}</dt>
      <dd className="font-display text-2xl tabular-nums">{value}</dd>
    </div>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-6 px-4 py-10">
      <div className="flex flex-col gap-1">
        <h1 className="text-3xl sm:text-4xl">Provider analytics</h1>
        <p className="text-sm">Bookings and revenue per airline and hotel, highest revenue first.</p>
      </div>
      {children}
    </main>
  );
}
