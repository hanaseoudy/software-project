import { Building2, Plane } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { SessionRecovery } from "@/components/auth";
import { EmptyState, ErrorState } from "@/components/feedback";
import { Pagination, parsePageParam } from "@/components/pagination";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { isApiError, isUnauthorized } from "@/lib/api";
import { serverFetch } from "@/lib/api/server";
import { cn } from "@/lib/utils";

import { ProviderActions } from "./provider-actions";
import {
  moderatorLabel,
  parseTypeParam,
  PROVIDER_TABS,
  providerLabel,
  providersApiPath,
  providersHref,
  type ProviderItem,
  type ProviderType,
  type ProvidersPage,
} from "./provider-types";

// ACC-9 (ACC-15): /admin/system/providers, admins only (the admin/system layout's RouteGuard; the
// backend checks the role too). PDF §9 admin dashboards: Dynamic SSR, with client row actions.
// One tab per provider type (?type=airline|hotel), each from its admin list (BE-5, 10 per page).
// ApiError is never re-thrown (frontend/README.md).
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Providers",
};

type SearchParams = Record<string, string | string[] | undefined>;

export default async function ProvidersPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const params = await searchParams;
  const type = parseTypeParam(params.type);
  const page = parsePageParam(params.page);
  const plural = type === "hotel" ? "hotels" : "airlines";

  let data: ProvidersPage;
  try {
    data = await serverFetch<ProvidersPage>(providersApiPath(type, page));
  } catch (error) {
    if (isUnauthorized(error)) return <SessionRecovery />;
    return (
      <Shell type={type}>
        <ErrorState
          title={`We couldn't load the ${plural}`}
          message={isApiError(error) ? error.message : "Something went wrong. Please try again."}
          backHref={providersHref(type, page)}
          backLabel="Try again"
        />
      </Shell>
    );
  }

  return (
    <Shell type={type}>
      {data.items.length === 0 ? (
        <EmptyState
          icon={type === "hotel" ? Building2 : Plane}
          title={data.total > 0 ? `No ${plural} on this page` : `No ${plural} yet`}
          message={
            data.total > 0
              ? `Go back to the first page to see the ${plural}.`
              : `${type === "hotel" ? "Hotels" : "Airlines"} appear here after an admin creates them.`
          }
          action={
            <Link
              href={data.total > 0 ? providersHref(type, 1) : `/admin/system/${plural}/new`}
              className={buttonVariants({ variant: "secondary" })}
            >
              {data.total > 0 ? "Go to the first page" : `Create ${type === "hotel" ? "a hotel" : "an airline"}`}
            </Link>
          }
        />
      ) : (
        <>
          <p aria-live="polite">{data.total === 1 ? `1 ${type}` : `${data.total} ${plural}`}</p>
          <ul className="flex flex-col gap-4" aria-label={type === "hotel" ? "Hotels" : "Airlines"}>
            {data.items.map((provider) => (
              <li
                key={provider.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-base border-2 border-border bg-secondary-background p-4 shadow-shadow"
              >
                <div className="flex min-w-0 flex-col gap-2">
                  <div className="flex flex-wrap items-center gap-3">
                    <h2 className="font-heading text-base [overflow-wrap:anywhere]">{providerLabel(provider)}</h2>
                    {provider.isActive ? (
                      <Badge className="bg-sage text-foreground">Active</Badge>
                    ) : (
                      <Badge className="bg-terracotta text-foreground">Deactivated</Badge>
                    )}
                  </div>
                  {provider.moderators && <Moderators provider={provider} />}
                </div>
                <ProviderActions provider={provider} type={type} />
              </li>
            ))}
          </ul>
        </>
      )}

      <Pagination
        page={data.page}
        totalPages={data.totalPages}
        label={type === "hotel" ? "Hotel pages" : "Airline pages"}
        getPageHref={(p) => providersHref(type, p)}
      />
    </Shell>
  );
}

/** ACC-13: who runs this hotel or airline. */
function Moderators({ provider }: { provider: ProviderItem }) {
  const moderators = provider.moderators ?? [];
  if (moderators.length === 0) return <p className="text-sm">No moderator assigned</p>;
  return (
    <div className="flex flex-col gap-1 text-sm">
      <span className="font-heading">{moderators.length === 1 ? "Moderator" : "Moderators"}</span>
      <ul aria-label={`Moderators of ${provider.name}`} className="flex flex-col gap-0.5">
        {moderators.map((moderator) => (
          <li key={moderator.id} className="[overflow-wrap:anywhere]">
            {moderatorLabel(moderator)}
          </li>
        ))}
      </ul>
    </div>
  );
}

function Shell({ type, children }: { type: ProviderType; children: React.ReactNode }) {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-4 py-10">
      <header className="flex flex-col gap-2">
        <Link href="/admin/system" className="w-fit text-sm font-heading underline underline-offset-2">
          ← Admin home
        </Link>
        <h1 className="text-3xl sm:text-4xl">Providers</h1>
        <p>
          Deactivate a hotel or airline to hide its listings from search and stop new bookings; confirmed bookings
          stay valid. Reactivate it to make it bookable again.
        </p>
      </header>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <nav aria-label="Provider type" className="flex flex-wrap gap-2">
          {PROVIDER_TABS.map((tab) => (
            <Link
              key={tab.type}
              href={providersHref(tab.type, 1)}
              aria-current={type === tab.type ? "page" : undefined}
              className={cn(buttonVariants({ variant: type === tab.type ? "default" : "secondary", size: "sm" }))}
            >
              {tab.label}
            </Link>
          ))}
        </nav>
        <Link
          href={type === "hotel" ? "/admin/system/hotels/new" : "/admin/system/airlines/new"}
          className={buttonVariants({ variant: "neutral", size: "sm" })}
        >
          {type === "hotel" ? "Create a hotel" : "Create an airline"}
        </Link>
      </div>
      {children}
    </main>
  );
}
