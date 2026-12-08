import { ScrollText } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { SessionRecovery } from "@/components/auth";
import { EmptyState, ErrorState } from "@/components/feedback";
import { Pagination, parsePageParam } from "@/components/pagination";
import { buttonVariants } from "@/components/ui/button";
import { isApiError, isUnauthorized, type FieldErrors } from "@/lib/api";
import { serverFetch } from "@/lib/api/server";

import { AuditFilters } from "./audit-filters";
import {
  actionLabel,
  AUDIT_LOGS_PATH,
  auditLogsApiPath,
  auditLogsHref,
  detailLines,
  formatWhen,
  hasFilters,
  parseFilters,
  targetLabel,
  type AuditLogsPage,
} from "./audit-types";

// GEN-5 (GEN-07): /admin/system/audit-logs, admins only (the admin/system layout's RouteGuard; the
// backend checks the role too). PDF §9 admin dashboards: Dynamic SSR. A read-only list of admin
// actions (who, what, when) from GET /api/admin/audit-logs, newest first, 10 per page (GEN-05).
// ApiError is never re-thrown (frontend/README.md).
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Audit log",
};

type SearchParams = Record<string, string | string[] | undefined>;

export default async function AuditLogsPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const params = await searchParams;
  const filters = parseFilters(params);
  const page = parsePageParam(params.page);
  // A new filter in the URL starts the form from it (also after "Clear filters").
  const filtersKey = auditLogsHref(filters, 1);

  let data: AuditLogsPage;
  try {
    data = await serverFetch<AuditLogsPage>(auditLogsApiPath(filters, page));
  } catch (error) {
    if (isUnauthorized(error)) return <SessionRecovery />;
    if (isApiError(error) && error.status === 400) {
      const fieldErrors: FieldErrors = Object.keys(error.fieldErrors).length ? error.fieldErrors : { to: [error.message] };
      return (
        <Shell>
          <AuditFilters key={filtersKey} initial={filters} errors={fieldErrors} />
        </Shell>
      );
    }
    return (
      <Shell>
        <AuditFilters key={filtersKey} initial={filters} />
        <ErrorState
          title="We couldn't load the audit log"
          message={isApiError(error) ? error.message : "Something went wrong. Please try again."}
          backHref={auditLogsHref(filters, page)}
          backLabel="Try again"
        />
      </Shell>
    );
  }

  const filtered = hasFilters(filters);

  return (
    <Shell>
      <AuditFilters key={filtersKey} initial={filters} />

      {data.items.length === 0 ? (
        <EmptyState
          icon={ScrollText}
          title={filtered ? "No entries match these filters" : "No admin actions yet"}
          message={
            data.total > 0
              ? "There are no entries on this page."
              : filtered
                ? "Try another action, target or date range."
                : "Suspensions, resets, deactivations and moderation actions will appear here."
          }
          action={
            filtered ? (
              <Link href={AUDIT_LOGS_PATH} className={buttonVariants({ variant: "secondary" })}>
                Show all entries
              </Link>
            ) : undefined
          }
        />
      ) : (
        <>
          <p aria-live="polite">{data.total === 1 ? "1 entry" : `${data.total} entries`}</p>
          <ul className="flex flex-col gap-4" aria-label="Audit log entries">
            {data.items.map((entry) => {
              const lines = detailLines(entry.details);
              return (
                <li
                  key={entry.id}
                  className="flex flex-col gap-3 rounded-base border-2 border-border bg-secondary-background p-4 shadow-shadow"
                >
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <h2 className="font-heading text-base">{actionLabel(entry.action)}</h2>
                    <time dateTime={entry.createdAt} className="text-sm">
                      {formatWhen(entry.createdAt)}
                    </time>
                  </div>
                  <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
                    <Detail label="By" value={entry.actor.name ?? "Deleted admin account"} />
                    <Detail label="Target" value={`${targetLabel(entry.targetType)} ${entry.targetId}`} />
                    {entry.reportId && <Detail label="From report" value={entry.reportId} />}
                    {lines.length > 0 && <Detail label="Details" value={lines.join(" · ")} />}
                  </dl>
                </li>
              );
            })}
          </ul>
        </>
      )}

      <Pagination
        page={data.page}
        totalPages={data.totalPages}
        label="Audit log pages"
        getPageHref={(p) => auditLogsHref(filters, p)}
      />
    </Shell>
  );
}

function Detail({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-col">
      <dt className="font-heading">{label}</dt>
      <dd className="[overflow-wrap:anywhere]">{value}</dd>
    </div>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-6 px-4 py-10">
      <header className="flex flex-col gap-2">
        <Link href="/admin/system" className="w-fit text-sm font-heading underline underline-offset-2">
          ← Admin home
        </Link>
        <h1 className="text-3xl sm:text-4xl">Audit log</h1>
        <p>Every admin action, newest first: who did what, to which account or content, and when. This list is read-only.</p>
      </header>
      {children}
    </main>
  );
}
