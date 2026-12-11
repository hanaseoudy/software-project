import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { SessionRecovery } from "@/components/auth";
import { EmptyState, ErrorState } from "@/components/feedback";
import { isApiError, isUnauthorized } from "@/lib/api";
import { serverFetch } from "@/lib/api/server";
import { FlightResults } from "@/app/(public)/flights/flight-results";
import type { ChosenOutbound, FlightSearchResponse } from "@/app/(public)/flights/search-params";
import { itineraryFlightQuery, itineraryPagesFromParams, itineraryResultsHref, itineraryValuesFromParams, sharedFlightValues } from "./itinerary-flight-search";
import { ItineraryFlightForm } from "./itinerary-flight-form";
import { itineraryPath, readOverview, validItineraryId } from "../overview-data";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Search itinerary flights" };
type Params = Record<string, string | string[] | undefined>;

export default async function ItineraryFlightsPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Params> }) {
  const { id } = await params; const query = await searchParams;
  if (!validItineraryId(id)) notFound();
  let overview;
  try { overview = await readOverview(serverFetch, id); }
  catch (error) {
    if (isUnauthorized(error)) return <SessionRecovery />;
    if (isApiError(error) && [400, 403, 404].includes(error.status)) notFound();
    return <main className="mx-auto w-full max-w-5xl px-4 py-10"><ErrorState title="We couldn't load this itinerary" message={isApiError(error) ? error.message : undefined} backHref={itineraryPath(id)} backLabel="Try again" /></main>;
  }
  const firstDay = overview.days[0]; const lastDay = overview.days.at(-1);
  if (!firstDay || !lastDay) return <main className="mx-auto w-full max-w-5xl px-4 py-10"><EmptyState title="Add a day before searching flights" message="Your itinerary needs a first day and destination city before flights can be searched." /></main>;
  const values = itineraryValuesFromParams(query, { departureDate: firstDay.date, returnDate: lastDay.date });
  const pages = itineraryPagesFromParams(query);
  const destination = overview.groups[0]?.city.name ?? firstDay.cityId;
  const hasSearch = Boolean(values.departureAirport);
  let data: FlightSearchResponse | undefined;
  let searchError: Record<string, string[]> | undefined;
  if (hasSearch) {
    try {
      data = await serverFetch<FlightSearchResponse>(`${itineraryPath(id)}/flights?${itineraryFlightQuery(values, pages)}`);
    } catch (error) {
      if (isUnauthorized(error)) return <SessionRecovery />;
      if (isApiError(error) && error.status === 400) searchError = error.fieldErrors;
      else if (isApiError(error) && error.status === 404) notFound();
      else return <main className="mx-auto w-full max-w-5xl px-4 py-10"><ErrorState title="We couldn't search flights" message={isApiError(error) ? error.message : undefined} backHref={itineraryPath(id) + "/flights"} backLabel="Try again" /></main>;
    }
  }
  const sharedValues = sharedFlightValues(values, destination);
  const choice: ChosenOutbound | undefined = data?.return && pages.out ? (() => { const flight = data.outbound.items.find((item: { _id: string }) => item._id === pages.out); const cabin = flight?.cabins.find((item: { cabinClass: string }) => item.cabinClass === pages.cabin); return flight && cabin ? { flightId: flight._id, flightNumber: flight.flightNumber, arrivalTime: flight.arrivalTime, cabinClass: cabin.cabinClass } : undefined; })() : undefined;
  return <main className="mx-auto flex w-full max-w-6xl flex-col gap-8 px-4 py-10 sm:px-6">
    <header><p className="text-sm font-heading uppercase tracking-widest">Itinerary flight search</p><h1 className="font-display text-3xl sm:text-4xl">Find flights for {overview.itinerary.title}</h1><p className="mt-2">Destinations are airports in {destination}. Dates use the itinerary days as defaults and may be changed.</p></header>
    <section className="rounded-base border-2 border-border bg-secondary-background p-5"><ItineraryFlightForm id={id} initial={values} defaultReturnDate={lastDay.date} errors={searchError} /></section>
    {data && <FlightResults data={data} values={sharedValues} pages={pages} choice={choice} resultsHrefOverride={next => itineraryResultsHref(id, values, next)} />}
  </main>;
}
