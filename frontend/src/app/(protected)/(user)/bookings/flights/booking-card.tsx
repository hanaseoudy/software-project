// FLT-25: one booking card: reference, flight, date, passengers, cabin and status, with a
// link to the booking's full details (/bookings/flights/[id], GET /api/flight-bookings/:id).

import { ArrowRight } from "lucide-react";
import Link from "next/link";

import { BookingStatusBadge } from "@/components/shared/booking-status-badge";
import { buttonVariants } from "@/components/ui/button";
import { formatAirportDateTime } from "@/lib/format";

import { humanize, LIST_HREF, type CardAirport, type CardLeg, type FlightBookingCard } from "./bookings-data";

const airportLabel = (airport: CardAirport | null) =>
  airport ? `${airport.city} (${airport.iataCode})` : "Unknown airport";

/** GEN-06: departure time in the departure airport's time zone. */
const departure = (leg: CardLeg) =>
  leg.from ? formatAirportDateTime(leg.departureUtc, leg.from.timezone, { showZone: true }) : null;

const flightLabel = (leg: CardLeg) => [leg.airline?.name, leg.flightNumber].filter(Boolean).join(" ");

function LegLine({ title, leg }: { title: string; leg: CardLeg }) {
  const time = departure(leg);
  return (
    <div className="flex flex-col">
      <dt className="font-heading">{title}</dt>
      <dd className="[overflow-wrap:anywhere]">
        {flightLabel(leg)}, {airportLabel(leg.from)} to {airportLabel(leg.to)}
        {time && <span className="block">Departs {time}</span>}
      </dd>
    </div>
  );
}

export function BookingCard({ booking }: { booking: FlightBookingCard }) {
  const reference = booking.bookingReference;
  const passengers = booking.passengers.length;
  return (
    <article className="flex flex-col gap-3 rounded-base border-2 border-border bg-secondary-background p-4 text-foreground shadow-shadow">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <h2 className="font-display text-xl [overflow-wrap:anywhere]">
          {airportLabel(booking.outbound.from)} to {airportLabel(booking.outbound.to)}
        </h2>
        <BookingStatusBadge status={booking.status} />
      </div>
      <p className="text-sm">
        Reference <span className="font-heading">{reference ?? "not ready yet"}</span> ·{" "}
        {humanize(booking.tripType)} · {humanize(booking.cabinClass)}
      </p>
      <dl className="flex flex-col gap-2 text-sm">
        <LegLine title={booking.return ? "Outbound" : "Flight"} leg={booking.outbound} />
        {booking.return && <LegLine title="Return" leg={booking.return} />}
        <div className="flex flex-col">
          <dt className="font-heading">
            {passengers} {passengers === 1 ? "passenger" : "passengers"}
          </dt>
          <dd className="[overflow-wrap:anywhere]">{booking.passengers.join(", ")}</dd>
        </div>
      </dl>
      <Link
        href={`${LIST_HREF}/${encodeURIComponent(booking.id)}`}
        className={buttonVariants({ variant: "secondary", className: "self-start" })}
      >
        View details
        <span className="sr-only"> of booking {reference ?? `to ${airportLabel(booking.outbound.to)}`}</span>
        <ArrowRight aria-hidden="true" />
      </Link>
    </article>
  );
}
