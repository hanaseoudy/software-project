import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { SessionRecovery } from "@/components/auth";
import { ErrorState, EmptyState } from "@/components/feedback";
import { isApiError, isUnauthorized, type FieldErrors } from "@/lib/api";
import { serverFetch } from "@/lib/api/server";

import { HotelResults } from "../../../../../(public)/hotels/hotel-results";
import { ItineraryHotelForm } from "./itinerary-hotel-form";
import { groupDates, hotelResultValues, hotelSearchPath, pageFromParams, valuesFromParams, type ItineraryGroupsResponse, type ItineraryHotelPage } from "./itinerary-hotel-search";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Search itinerary hotels" };

type Params = Record<string, string | string[] | undefined>;
const validId = (id: string) => /^[a-f\d]{24}$/i.test(id);

export default async function ItineraryHotelsPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Params> }) {
  const { id } = await params;
  if (!validId(id)) notFound();
  const query = await searchParams;
  const values = valuesFromParams(query);
  const page = pageFromParams(query);
  let groups: ItineraryGroupsResponse;
  try {
    groups = await serverFetch<ItineraryGroupsResponse>(`/itineraries/${encodeURIComponent(id)}/groups`);
  } catch (error) {
    if (isUnauthorized(error)) return <SessionRecovery />;
    if (isApiError(error) && [400, 403, 404].includes(error.status)) notFound();
    return <main className="mx-auto w-full max-w-5xl px-4 py-10"><ErrorState title="We couldn't load the itinerary groups" error={error} backHref={`/itineraries/${encodeURIComponent(id)}/hotels`} backLabel="Try again" /></main>;
  }
  const selected = groups.groups.find(group => group.firstDay.id === values.groupFirstDayId);
  const dates = groupDates(selected);
  const hasSearch = Boolean(values.groupFirstDayId);
  let results: ItineraryHotelPage | null = null;
  let fieldErrors: FieldErrors = {};
  let failure: unknown = null;
  if (hasSearch) {
    try {
      results = await serverFetch<ItineraryHotelPage>(hotelSearchPath(id, values, page));
    } catch (error) {
      // Same handling as the groups request: an expired session or a removed itinerary is not a search error.
      if (isUnauthorized(error)) return <SessionRecovery />;
      if (isApiError(error) && [403, 404].includes(error.status)) notFound();
      if (isApiError(error) && error.status === 400 && Object.keys(error.fieldErrors).length) fieldErrors = error.fieldErrors;
      else failure = error;
    }
  }
  return (
    <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-8 px-4 py-10 sm:px-6">
      <header className="flex flex-col gap-3"><p className="text-sm font-heading uppercase tracking-widest">Plan your itinerary</p><h1 className="text-3xl sm:text-4xl">Find hotels for this itinerary</h1><p className="max-w-2xl">Choose a city group. The stay dates and destination come from your itinerary and cannot be changed here.</p></header>
      {groups.groups.length ? <ItineraryHotelForm groups={groups.groups} values={values} fieldErrors={fieldErrors} /> : <EmptyState title="Add a city day first" message="Hotels can be searched after this itinerary has at least one city group." />}
      {failure ? <ErrorState title="We couldn't search hotels" error={failure} backHref={hotelSearchPath(id, values, page)} backLabel="Try again" /> : results && dates && <HotelResults data={results} values={hotelResultValues(dates, values)} detailQuery={`checkIn=${encodeURIComponent(dates.checkIn)}&checkOut=${encodeURIComponent(dates.checkOut)}`} resultsHref={(nextPage: number) => hotelSearchPath(id, values, nextPage)} />}
    </main>
  );
}
