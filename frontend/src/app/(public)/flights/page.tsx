import type { Metadata } from "next";

import { ErrorState } from "@/components/feedback";
import { parsePageParam } from "@/components/pagination";
import { isApiError, type FieldErrors } from "@/lib/api";
import { serverFetch } from "@/lib/api/server";

import type { FlightDetailsData } from "./[id]/flight-details";
import { FlightResults } from "./flight-results";
import { FlightSearchForm } from "./search-form";
import {
  backendQuery,
  first,
  hasSearch,
  resultsHref,
  valuesFromParams,
  type ChosenOutbound,
  type FlightSearchResponse,
  type FlightSearchValues,
} from "./search-params";

// FLT-1 (FLT-11, FLT-12 a/c, FLT-15, FLT-30, GEN-04, GEN-05, GEN-06): /flights, open to guests
// and registered users. PDF §9 flight search: Dynamic SSR. The search is in the URL; the page
// asks GET /api/flights/search on the server (only Scheduled flights of active airlines with
// enough free seats, FLT-30) with page and returnPage, so the backend returns each list one page
// of 10 at a time (GEN-05). Backend field errors (400) go back to the form next to their fields
// (GEN-02); a 400 with one message (for example "minPrice cannot be greater than maxPrice") is
// shown above the results. ApiError is never re-thrown (frontend/README.md, "Errors in Server
// Components").
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Search flights",
};

type SearchParams = Record<string, string | string[] | undefined>;

/**
 * Round trip: the outbound flight and cabin in ?out=&cabin=. It is usually on the outbound page
 * shown (the search lists only cabins with enough seats for the party); otherwise it is read
 * with GET /api/flights/:id and its cabin must still have a seat for every adult and child
 * (infants take no seat, FLT-12 b). A choice that is gone (not Scheduled, no such cabin, too few
 * seats, not found) is ignored, so the user chooses again before entering any passenger.
 */
async function resolveChoice(
  data: FlightSearchResponse,
  values: FlightSearchValues,
  out?: string,
  cabin?: string,
): Promise<ChosenOutbound | undefined> {
  if (!data.return || !out || !cabin) return undefined;
  const listed = data.outbound.items.find((flight) => flight._id === out);
  if (listed) {
    return listed.cabins.some((c) => c.cabinClass === cabin)
      ? { flightId: out, flightNumber: listed.flightNumber, arrivalTime: listed.arrivalTime, cabinClass: cabin }
      : undefined;
  }
  const seatsNeeded = Number(values.adults) + Number(values.children);
  try {
    const flight = await serverFetch<FlightDetailsData>(`/flights/${encodeURIComponent(out)}`);
    const ok =
      flight.status === "SCHEDULED" && flight.cabins.some((c) => c.cabinClass === cabin && c.seatsRemaining >= seatsNeeded);
    return ok ? { flightId: out, flightNumber: flight.flightNumber, arrivalTime: flight.arrivalTime, cabinClass: cabin } : undefined;
  } catch {
    return undefined;
  }
}

export default async function FlightSearchPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const params = await searchParams;
  const values = valuesFromParams(params);
  const pages = { page: parsePageParam(params.page), returnPage: parsePageParam(params.returnPage) };
  const out = first(params.out) || undefined;
  const cabin = first(params.cabin) || undefined;

  let data: FlightSearchResponse | null = null;
  let choice: ChosenOutbound | undefined;
  let fieldErrors: FieldErrors = {};
  let invalid: string | null = null;
  let failure: string | null = null;

  if (hasSearch(params)) {
    try {
      data = await serverFetch<FlightSearchResponse>(`/flights/search?${backendQuery(values, pages)}`);
      choice = await resolveChoice(data, values, out, cabin);
    } catch (error) {
      if (isApiError(error) && error.status === 400) {
        if (Object.keys(error.fieldErrors).length > 0) fieldErrors = error.fieldErrors;
        else invalid = error.message;
      } else {
        failure = isApiError(error) ? error.message : "Something went wrong. Please try again.";
      }
    }
  }

  return (
    <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-6 px-4 py-10">
      <header className="flex flex-col gap-2">
        <h1 className="text-3xl sm:text-4xl">Find a flight</h1>
        <p>Choose where you fly and when, then pick a flight and a cabin with enough free seats for everyone.</p>
      </header>

      {/* key: a new URL starts the form again from that URL's values and errors. */}
      <FlightSearchForm key={JSON.stringify(params)} initialValues={values} initialErrors={fieldErrors} />

      {failure && (
        <ErrorState
          title="We couldn't search flights"
          message={failure}
          backHref={resultsHref(values, { ...pages, out, cabin })}
          backLabel="Try again"
        />
      )}
      {(invalid || Object.keys(fieldErrors).length > 0) && (
        <p role="alert" className="font-heading text-main">
          {invalid ? `${invalid}. Please change the search and try again.` : "Please fix the highlighted fields and search again."}
        </p>
      )}
      {data && <FlightResults data={data} values={values} pages={pages} choice={choice} />}
    </main>
  );
}
