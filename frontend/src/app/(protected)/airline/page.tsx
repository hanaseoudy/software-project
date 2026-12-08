import type { Metadata } from "next";
import Link from "next/link";

import { SessionRecovery } from "@/components/auth";
import { ErrorState } from "@/components/feedback";
import { pageHref, parsePageParam } from "@/components/pagination";
import { buttonVariants } from "@/components/ui/button";
import { isApiError, isUnauthorized, type Paginated } from "@/lib/api";
import { serverFetch } from "@/lib/api/server";

import { MyFlights, NEW_FLIGHT_HREF, type ModeratorFlight } from "./my-flights";

// FLT-9 (ACC-04, FLT-30): /airline, the airline moderator's home page (ACC-04 lands here after
// login, lib/auth/navigation.ts homeFor). Airline moderators only: the airline layout's
// RouteGuard (role from GET /api/auth/me with providerId) and the backend's role check.
// Dynamic SSR (PDF §9, moderator dashboards): GET /api/flights?page= lists the flights of the
// moderator's own airline (from their assignment, never from the URL), 10 per page (GEN-05).
// Errors follow frontend/README.md "Errors in Server Components": no re-throw.
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Airline dashboard",
};

type SearchParams = Record<string, string | string[] | undefined>;

export default async function AirlineHomePage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const params = await searchParams;
  const page = parsePageParam(params.page);

  let data: Paginated<ModeratorFlight> | null = null;
  let error: unknown = null;
  try {
    data = await serverFetch<Paginated<ModeratorFlight>>(`/flights?page=${page}`);
  } catch (caught) {
    error = caught;
  }

  if (error !== null && isUnauthorized(error)) return <SessionRecovery />;

  const airlineName = data?.items[0]?.airline?.name;
  const noAirline = isApiError(error) && error.status === 404;
  // The header button is left out when it can't be used (no airline linked) and when the empty
  // state already offers its own "Add flight".
  const showAddFlight = !noAirline && data?.total !== 0;

  return (
    <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-6 px-4 py-10">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="flex flex-col gap-1">
          <h1 className="text-3xl sm:text-4xl">Your flights</h1>
          {airlineName && <p className="[overflow-wrap:anywhere]">{airlineName}</p>}
        </div>
        {showAddFlight && (
          <Link href={NEW_FLIGHT_HREF} className={buttonVariants({ className: "self-start sm:self-auto" })}>
            Add flight
          </Link>
        )}
      </header>

      {data && <MyFlights data={data} pageHref={(target) => pageHref("/airline", params, target)} />}

      {error !== null &&
        (noAirline ? (
          <ErrorState
            title="No airline is linked to your account"
            message="Ask an admin to assign you to your airline, then log in again."
            hideBack
          />
        ) : (
          <ErrorState
            title="We couldn't load your flights"
            message={isApiError(error) ? error.message : undefined}
            backHref={pageHref("/airline", params, page)}
            backLabel="Try again"
          />
        ))}
    </main>
  );
}
