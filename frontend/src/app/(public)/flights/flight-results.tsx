// FLT-1 (FLT-11, FLT-12 a/c, FLT-15, GEN-04, GEN-05, GEN-06): the flight search results. No
// hooks, so the server page renders it. Every choice is a link that keeps the search in the URL:
//   one way:    choose a flight's cabin -> /flights/book (FLT-3)
//   round trip: choose the outbound cabin (?out=&cabin=), then a return flight in the same
//               cabin -> /flights/book. Agreed decision: the two lists are side by side.
// Times are each airport's local time (GEN-06). The backend returns each list one page of 10 at
// a time (GEN-05); the page links keep the search, the other list's page and the choice.

import { Check, PlaneLanding, PlaneTakeoff } from "lucide-react";
import Link from "next/link";

import { EmptyState } from "@/components/feedback";
import { Pagination } from "@/components/pagination";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import type { Paginated } from "@/lib/api";
import { formatAirportDateTime, formatMoney } from "@/lib/format";

import {
  bookingHref,
  cabinLabel,
  formatDuration,
  partyText,
  resultsHref,
  type ChosenOutbound,
  type FlightSearchCabin,
  type FlightSearchFlight,
  type FlightSearchResponse,
  type FlightSearchValues,
  type ResultPages,
} from "./search-params";

interface Props {
  data: FlightSearchResponse;
  values: FlightSearchValues;
  /** The page of each list (as in the URL). */
  pages: Pick<ResultPages, "page" | "returnPage">;
  /** Round trip: the outbound flight and cabin chosen, checked by the page (it may be on another page). */
  choice?: ChosenOutbound;
  /** Optional route-specific URL builder; booking and detail links remain the FLT-1 flow. */
  resultsHrefOverride?: (pages: ResultPages) => string;
}

const plural = (count: number, one: string, many = `${one}s`) => `${count} ${count === 1 ? one : many}`;

export function FlightResults({ data, values, pages, choice, resultsHrefOverride }: Props) {
  const roundTrip = data.return !== undefined;
  const keep: ResultPages = { page: pages.page, returnPage: pages.returnPage, out: choice?.flightId, cabin: choice?.cabinClass };
  const pageHref = (next: ResultPages) => resultsHrefOverride?.(next) ?? resultsHref(values, next);

  const outbound = (
    <FlightList
      id="outbound"
      title={roundTrip ? "Outbound flights" : "Flights"}
      list={data.outbound}
      pageHref={(page) => pageHref({ ...keep, page })}
      action={(flight, cabin) => {
        if (!roundTrip) {
          return (
            <Link
              href={bookingHref(values, flight._id, cabin.cabinClass)}
              className={buttonVariants({ size: "sm" })}
              aria-label={`Select ${cabinLabel(cabin.cabinClass)} on flight ${flight.flightNumber}`}
            >
              Select
            </Link>
          );
        }
        if (choice?.flightId === flight._id && choice.cabinClass === cabin.cabinClass) {
          return (
            <span className="flex items-center gap-1 font-heading text-sm" aria-current="true">
              <Check aria-hidden="true" className="size-4" /> Chosen
            </span>
          );
        }
        return (
          <Link
            href={pageHref({ ...keep, out: flight._id, cabin: cabin.cabinClass })}
            scroll={false}
            className={buttonVariants({ size: "sm", variant: choice ? "neutral" : "default" })}
            aria-label={`Choose ${cabinLabel(cabin.cabinClass)} on outbound flight ${flight.flightNumber}`}
          >
            Choose
          </Link>
        );
      }}
    />
  );

  if (!roundTrip) {
    return (
      <section aria-labelledby="results-heading" className="flex flex-col gap-4">
        <ResultsIntro values={values} />
        {outbound}
      </section>
    );
  }

  const returning = (
    <FlightList
      id="return"
      title="Return flights"
      list={data.return!}
      pageHref={(returnPage) => pageHref({ ...keep, returnPage })}
      action={(flight, cabin) => {
        if (!choice) return <span className="text-sm">Choose your outbound flight first.</span>;
        if (cabin.cabinClass !== choice.cabinClass) {
          return <span className="text-sm">Not the {cabinLabel(choice.cabinClass)} cabin you chose.</span>;
        }
        if (Date.parse(flight.departureTime) <= Date.parse(choice.arrivalTime)) {
          return <span className="text-sm">Leaves before your outbound flight lands.</span>;
        }
        return (
          <Link
            href={bookingHref(values, choice.flightId, cabin.cabinClass, flight._id)}
            className={buttonVariants({ size: "sm" })}
            aria-label={`Choose ${cabinLabel(cabin.cabinClass)} on return flight ${flight.flightNumber} and continue`}
          >
            Choose and continue
          </Link>
        );
      }}
    />
  );

  return (
    <section aria-labelledby="results-heading" className="flex flex-col gap-4">
      <ResultsIntro values={values} />
      <p role="status" className="rounded-base border-2 border-border bg-secondary-background p-3 text-sm">
        {choice ? (
          <>
            <span className="font-heading">Outbound chosen:</span> flight {choice.flightNumber},{" "}
            {cabinLabel(choice.cabinClass)}. Now choose a return flight in the same cabin.
          </>
        ) : (
          <>
            <span className="font-heading">Step 1:</span> choose an outbound flight and cabin.{" "}
            <span className="font-heading">Step 2:</span> choose a return flight in the same cabin.
          </>
        )}
      </p>
      <div className="grid items-start gap-6 lg:grid-cols-2">
        {outbound}
        {returning}
      </div>
    </section>
  );
}

function ResultsIntro({ values }: { values: FlightSearchValues }) {
  return (
    <div className="flex flex-col gap-1">
      <h2 id="results-heading" className="text-2xl">
        {values.departureAirport} to {values.arrivalAirport}
      </h2>
      <p className="text-sm">
        {partyText(values)}
        {values.cabinClass ? ` · ${cabinLabel(values.cabinClass)} only` : ""}. Times are local at each airport. The total is
        for all passengers (an infant pays 10% of the fare).
      </p>
    </div>
  );
}

function FlightList({
  id,
  title,
  list,
  pageHref,
  action,
}: {
  id: string;
  title: string;
  list: Paginated<FlightSearchFlight>;
  pageHref: (page: number) => string;
  action: (flight: FlightSearchFlight, cabin: FlightSearchCabin) => React.ReactNode;
}) {
  const headingId = `${id}-heading`;
  if (list.items.length === 0) {
    // A page past the end of a non-empty list offers the first page instead.
    const pastTheEnd = list.total > 0;
    return (
      <section aria-labelledby={headingId} className="flex flex-col gap-3">
        <h3 id={headingId} className="text-xl">
          {title}
        </h3>
        <EmptyState
          variant="search"
          headingLevel={3}
          title="No flights found"
          message={
            pastTheEnd
              ? "There are no flights on this page. Go back to the first page."
              : "No scheduled flight has enough free seats on this date. Try another date, fewer passengers or wider filters."
          }
          action={
            pastTheEnd ? (
              <Link href={pageHref(1)} className={buttonVariants()}>
                First page
              </Link>
            ) : undefined
          }
        />
      </section>
    );
  }

  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-3">
      <h3 id={headingId} className="text-xl">
        {title} <span className="font-base text-base">({plural(list.total, "flight")})</span>
      </h3>
      <ul className="flex flex-col gap-4" aria-label={title}>
        {list.items.map((flight) => (
          <li key={flight._id}>
            <FlightCard flight={flight} action={action} />
          </li>
        ))}
      </ul>
      <Pagination page={list.page} totalPages={list.totalPages} label={`${title} pages`} getPageHref={pageHref} />
    </section>
  );
}

function FlightCard({
  flight,
  action,
}: {
  flight: FlightSearchFlight;
  action: (flight: FlightSearchFlight, cabin: FlightSearchCabin) => React.ReactNode;
}) {
  const dep = flight.departureAirport;
  const arr = flight.arrivalAirport;
  return (
    <article className="flex flex-col gap-3 rounded-base border-2 border-border bg-background p-4 shadow-shadow">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h4 className="font-display text-lg">
          {flight.airline?.name ? `${flight.airline.name} ` : ""}
          {flight.flightNumber}
        </h4>
        <Link href={`/flights/${encodeURIComponent(flight._id)}`} className="text-sm underline underline-offset-2">
          Flight details<span className="sr-only"> for {flight.flightNumber}</span>
        </Link>
      </div>
      <dl className="grid gap-2 text-sm sm:grid-cols-3">
        <div className="flex flex-col">
          <dt className="flex items-center gap-1 font-heading">
            <PlaneTakeoff aria-hidden="true" className="size-4" /> Departs {dep.iataCode}
          </dt>
          <dd>{formatAirportDateTime(flight.departureTime, dep.timezone)}</dd>
        </div>
        <div className="flex flex-col">
          <dt className="flex items-center gap-1 font-heading">
            <PlaneLanding aria-hidden="true" className="size-4" /> Arrives {arr.iataCode}
          </dt>
          <dd>{formatAirportDateTime(flight.arrivalTime, arr.timezone)}</dd>
        </div>
        <div className="flex flex-col">
          <dt className="font-heading">Duration</dt>
          <dd>{formatDuration(flight)}</dd>
        </div>
      </dl>
      <ul className="flex flex-col gap-2" aria-label={`Cabins on flight ${flight.flightNumber}`}>
        {flight.cabins.map((cabin) => (
          <li
            key={cabin.cabinId}
            className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-base border-2 border-border bg-secondary-background p-3"
          >
            <div className="flex flex-col gap-1 text-sm">
              <span className="flex flex-wrap items-center gap-2">
                <Badge variant="neutral">{cabinLabel(cabin.cabinClass)}</Badge>
                <span>{plural(cabin.seatsRemaining, "seat")} left</span>
              </span>
              <span>
                <span className="font-heading">{formatMoney(cabin.fare, "USD")}</span> per seat ·{" "}
                <span className="font-heading">{formatMoney(cabin.totalPrice, "USD")}</span> in total
              </span>
            </div>
            {action(flight, cabin)}
          </li>
        ))}
      </ul>
    </article>
  );
}
