import type { Metadata } from "next";

import { ErrorState } from "@/components/feedback";
import { parsePageParam } from "@/components/pagination";
import { isApiError, type FieldErrors } from "@/lib/api";
import { serverFetch } from "@/lib/api/server";

import { FlightResults } from "./flight-results";
import { FlightSearchForm } from "./search-form";
import { first, hasSearch, resultsHref, searchQuery, valuesFromParams, type FlightSearchResponse } from "./search-params";

// FLT-1 (FLT-11, FLT-12 a/c, FLT-15, FLT-30, GEN-04, GEN-05, GEN-06): /flights, open to guests
// and registered users. PDF §9 flight search: Dynamic SSR. The search is in the URL; the page
// asks GET /api/flights/search on the server (only Scheduled flights of active airlines with
// enough free seats, FLT-30) and shows each list 10 flights a page (the backend returns whole
// lists). Backend field errors (400) go back to the form next to their fields (GEN-02); a 400
// with one message (for example "minPrice cannot be greater than maxPrice") is shown above the
// results. ApiError is never re-thrown (frontend/README.md, "Errors in Server Components").
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Search flights",
};

type SearchParams = Record<string, string | string[] | undefined>;

export default async function FlightSearchPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const params = await searchParams;
  const values = valuesFromParams(params);
  const pages = {
    page: parsePageParam(params.page),
    returnPage: parsePageParam(params.returnPage),
    out: first(params.out) || undefined,
    cabin: first(params.cabin) || undefined,
  };

  let data: FlightSearchResponse | null = null;
  let fieldErrors: FieldErrors = {};
  let invalid: string | null = null;
  let failure: string | null = null;

  if (hasSearch(params)) {
    try {
      data = await serverFetch<FlightSearchResponse>(`/flights/search?${searchQuery(values)}`);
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
          backHref={resultsHref(values, pages)}
          backLabel="Try again"
        />
      )}
      {(invalid || Object.keys(fieldErrors).length > 0) && (
        <p role="alert" className="font-heading text-main">
          {invalid ? `${invalid}. Please change the search and try again.` : "Please fix the highlighted fields and search again."}
        </p>
      )}
      {data && <FlightResults data={data} values={values} pages={pages} />}
    </main>
  );
}
