import type { Metadata } from "next";

import { ErrorState } from "@/components/feedback";
import { isApiError, type FieldErrors, type Paginated } from "@/lib/api";
import { serverFetch } from "@/lib/api/server";

import { HotelResults } from "./hotel-results";
import { HotelSearchForm } from "./search-form";
import { hasSearch, searchQuery, valuesFromParams, type HotelSearchResult } from "./search-params";
import { parsePageParam } from "@/components/pagination";

// HTL-1 (HTL-11, HTL-12, GEN-04, GEN-05): /hotels, open to guests and registered users.
// PDF §9 hotel search: Dynamic SSR. The search is in the URL; the page asks
// GET /api/hotels/search on the server and renders one page of 10 results. Backend
// validation errors (400) go back to the form next to their fields (GEN-02). ApiError is
// never re-thrown (frontend/README.md, "Errors in Server Components").
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Search hotels",
};

type SearchParams = Record<string, string | string[] | undefined>;

export default async function HotelSearchPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const params = await searchParams;
  const values = valuesFromParams(params);
  const page = parsePageParam(params.page);

  let data: Paginated<HotelSearchResult> | null = null;
  let fieldErrors: FieldErrors = {};
  let failure: string | null = null;

  if (hasSearch(params)) {
    try {
      data = await serverFetch<Paginated<HotelSearchResult>>(`/hotels/search?${searchQuery(values, page)}`);
    } catch (error) {
      if (isApiError(error) && error.status === 400 && Object.keys(error.fieldErrors).length > 0) {
        fieldErrors = error.fieldErrors;
      } else {
        failure = isApiError(error) ? error.message : "Something went wrong. Please try again.";
      }
    }
  }

  return (
    <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-6 px-4 py-10">
      <header className="flex flex-col gap-2">
        <h1 className="text-3xl sm:text-4xl">Find a hotel</h1>
        <p>Choose where and when you want to stay, then compare hotels that have free rooms for your whole stay.</p>
      </header>

      {/* key: a new URL starts the form again from that URL's values and errors. */}
      <HotelSearchForm key={JSON.stringify(params)} initialValues={values} initialErrors={fieldErrors} />

      {failure && (
        <ErrorState
          title="We couldn't search hotels"
          message={failure}
          backHref={`/hotels?${searchQuery(values, page)}`}
          backLabel="Try again"
        />
      )}
      {Object.keys(fieldErrors).length > 0 && (
        <p role="alert" className="font-heading text-main">
          Please fix the highlighted fields and search again.
        </p>
      )}
      {data && <HotelResults data={data} values={values} />}
    </main>
  );
}
