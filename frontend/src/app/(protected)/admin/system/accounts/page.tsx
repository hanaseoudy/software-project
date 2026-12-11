import { UserX } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { SessionRecovery } from "@/components/auth";
import { EmptyState, ErrorState } from "@/components/feedback";
import { Pagination, parsePageParam } from "@/components/pagination";
import { buttonVariants } from "@/components/ui/button";
import { isApiError, isUnauthorized, type FieldErrors } from "@/lib/api";
import { serverFetch } from "@/lib/api/server";

import { AccountActions } from "./account-actions";
import { AccountFilters } from "./account-filters";
import { AccountStatusBadge } from "./account-status-badge";
import {
  ACCOUNTS_PATH,
  accountsApiPath,
  accountsHref,
  formatRegistered,
  hasFilters,
  parseFilters,
  roleLabel,
  type AccountsPage,
} from "./account-types";

// ACC-7 (ACC-14, ACC-15, ACC-16, ACC-07a): /admin/system/accounts, admins only (the admin/system
// layout's RouteGuard; the backend checks the role too). PDF §9 admin dashboards: Dynamic SSR,
// with client row actions. Accounts: GET /api/admin/accounts?search=&role=&status=&page=
// (newest first, 10 per page, GEN-05). ApiError is never re-thrown (frontend/README.md).
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Accounts",
};

type SearchParams = Record<string, string | string[] | undefined>;

export default async function AccountsPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const params = await searchParams;
  const filters = parseFilters(params);
  const page = parsePageParam(params.page);
  // A new filter in the URL starts the form from it (also after "Clear filters").
  const filtersKey = accountsHref(filters, 1);

  let data: AccountsPage;
  try {
    data = await serverFetch<AccountsPage>(accountsApiPath(filters, page));
  } catch (error) {
    if (isUnauthorized(error)) return <SessionRecovery />;
    if (isApiError(error) && error.status === 400) {
      const fieldErrors: FieldErrors = Object.keys(error.fieldErrors).length
        ? error.fieldErrors
        : { search: [error.message] };
      return (
        <Shell>
          <AccountFilters key={filtersKey} initial={filters} errors={fieldErrors} />
        </Shell>
      );
    }
    return (
      <Shell>
        <AccountFilters key={filtersKey} initial={filters} />
        <ErrorState
          title="We couldn't load the accounts"
          message={isApiError(error) ? error.message : "Something went wrong. Please try again."}
          backHref={accountsHref(filters, page)}
          backLabel="Try again"
        />
      </Shell>
    );
  }

  const filtered = hasFilters(filters);

  return (
    <Shell>
      <AccountFilters key={filtersKey} initial={filters} />

      {data.items.length === 0 ? (
        <EmptyState
          icon={UserX}
          title={filtered ? "No accounts match these filters" : "No accounts yet"}
          message={
            data.total > 0
              ? "There are no accounts on this page."
              : filtered
                ? "Try another name, email, role or status."
                : "Accounts will appear here when people register."
          }
          action={
            filtered ? (
              <Link href={ACCOUNTS_PATH} className={buttonVariants({ variant: "secondary" })}>
                Show all accounts
              </Link>
            ) : undefined
          }
        />
      ) : (
        <>
          <p aria-live="polite">{data.total === 1 ? "1 account" : `${data.total} accounts`}</p>
          <ul className="flex flex-col gap-4" aria-label="Accounts">
            {data.items.map((account) => (
              <li
                key={account.id}
                className="flex flex-col gap-3 rounded-base border-2 border-border bg-secondary-background p-4 shadow-shadow"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="font-heading text-base [overflow-wrap:anywhere]">
                    {account.firstName} {account.lastName}
                  </h2>
                  <AccountStatusBadge status={account.status} />
                </div>
                <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-3">
                  <Detail label="Email" value={account.email} />
                  <Detail label="Role" value={roleLabel(account.role)} />
                  <Detail label="Registered" value={formatRegistered(account.registeredAt)} />
                </dl>
                <AccountActions account={account} />
              </li>
            ))}
          </ul>
        </>
      )}

      <Pagination
        page={data.page}
        totalPages={data.totalPages}
        label="Account pages"
        getPageHref={(p) => accountsHref(filters, p)}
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
        <h1 className="text-3xl sm:text-4xl">Accounts</h1>
        <p>Search all accounts, suspend or reactivate users and moderators, and reset passwords.</p>
      </header>
      {children}
    </main>
  );
}
