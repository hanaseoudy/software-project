// FLT-6 (FLT-23): what /flight-bookings/[id]/confirmation shows. Used by the page (server)
// and by <ConfirmationPoller /> (browser) once the payment is confirmed.

import Link from "next/link";

import { BookingStatusBadge } from "@/components/shared/booking-status-badge";
import { buttonVariants } from "@/components/ui/button";
import { formatAirportDateTime, formatMoney } from "@/lib/format";

import { humanize, type ConfirmationAirport, type FlightBookingConfirmation } from "./confirmation-data";
import { ETicketButton } from "./e-ticket-button";

export const MY_BOOKINGS_HREF = "/bookings/flights";
export const SEARCH_HREF = "/flights";

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

function airportLabel(airport: ConfirmationAirport) {
  return `${airport.name} (${airport.iataCode}), ${airport.city}`;
}

export function ConfirmationShell({ children }: { children: React.ReactNode }) {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-4 py-10">
      <h1 className="text-3xl sm:text-4xl">Your flight booking</h1>
      {children}
    </main>
  );
}

export function Notice({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-2 rounded-base border-2 border-border bg-secondary-background p-4 text-foreground shadow-shadow">
      <h2 className="font-display text-xl">{title}</h2>
      <div className="text-sm">{children}</div>
    </div>
  );
}

export function BookingConfirmation({ booking }: { booking: FlightBookingConfirmation }) {
  return (
    <div className="flex flex-col gap-6">
      <section
        aria-labelledby="booking-reference"
        className="flex flex-col gap-3 rounded-base border-2 border-border bg-secondary-background p-4 text-foreground shadow-shadow"
      >
        <h2 className="font-display text-xl">Booking confirmed</h2>
        <p className="flex flex-col gap-1">
          <span id="booking-reference" className="text-sm">
            Booking reference
          </span>
          <span className="font-display text-3xl [overflow-wrap:anywhere]">{booking.bookingReference}</span>
        </p>
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <BookingStatusBadge status={booking.status} />
          <span>
            {humanize(booking.tripType)} · {humanize(booking.cabinClass)} ·{" "}
            {plural(booking.passengers.length, "passenger", "passengers")}
          </span>
        </div>
        <ETicketButton bookingId={booking.bookingId} bookingReference={booking.bookingReference} />
      </section>

      <section aria-labelledby="flights-heading" className="flex flex-col gap-3">
        <h2 id="flights-heading" className="text-2xl">
          Flights
        </h2>
        <ul className="flex flex-col gap-3">
          {booking.flights.map((flight) => (
            <li key={flight.segment} className="flex flex-col gap-2 rounded-base border-2 border-border bg-background p-4 shadow-shadow">
              <h3 className="font-heading">
                {humanize(flight.segment)}: {flight.airlineName} {flight.flightNumber}
              </h3>
              <dl className="grid gap-x-4 gap-y-1 text-sm sm:grid-cols-[auto_1fr]">
                <dt className="font-heading">Departs</dt>
                <dd className="[overflow-wrap:anywhere]">
                  {airportLabel(flight.departureAirport)},{" "}
                  {formatAirportDateTime(flight.departureTime, flight.departureAirport.timezone, { showZone: true })}
                </dd>
                <dt className="font-heading">Arrives</dt>
                <dd className="[overflow-wrap:anywhere]">
                  {airportLabel(flight.arrivalAirport)},{" "}
                  {formatAirportDateTime(flight.arrivalTime, flight.arrivalAirport.timezone, { showZone: true })}
                </dd>
                <dt className="font-heading">Duration</dt>
                <dd>
                  {Math.floor(flight.durationMinutes / 60)}h {flight.durationMinutes % 60}m
                </dd>
              </dl>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="passengers-heading" className="flex flex-col gap-3">
        <h2 id="passengers-heading" className="text-2xl">
          Passengers
        </h2>
        <ul className="flex flex-col gap-2">
          {booking.passengers.map((passenger, index) => (
            <li
              key={index}
              className="flex flex-wrap items-baseline justify-between gap-2 rounded-base border-2 border-border bg-background p-3"
            >
              <span className="font-heading [overflow-wrap:anywhere]">
                {passenger.firstName} {passenger.lastName}
              </span>
              <span className="text-sm">
                {humanize(passenger.type)} · {plural(passenger.baggage.length, "bag", "bags")}
                {passenger.extraBags > 0 && ` (${passenger.extraBags} extra)`}
              </span>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="payment-heading" className="flex flex-col gap-3">
        <h2 id="payment-heading" className="text-2xl">
          Payment
        </h2>
        <dl className="flex flex-col gap-2 text-sm">
          <div className="flex justify-between gap-2">
            <dt>Seat fares</dt>
            <dd className="tabular-nums">{formatMoney(booking.pricing.fareTotal, booking.pricing.currency)}</dd>
          </div>
          <div className="flex justify-between gap-2">
            <dt>Baggage fees</dt>
            <dd className="tabular-nums">{formatMoney(booking.pricing.baggageFees, booking.pricing.currency)}</dd>
          </div>
          <div className="flex flex-wrap items-baseline justify-between gap-2 rounded-base border-2 border-border bg-mustard p-4 text-foreground">
            <dt className="font-heading">Total paid</dt>
            <dd className="font-display text-2xl tabular-nums">
              {formatMoney(booking.pricing.total, booking.pricing.currency)}
            </dd>
          </div>
        </dl>
      </section>

      <Link href={MY_BOOKINGS_HREF} className={buttonVariants({ variant: "secondary", className: "self-start" })}>
        My flight bookings
      </Link>
    </div>
  );
}

/** GEN-11: Expired (the hold ended before payment) or Cancelled. No e-ticket for either. */
export function BookingClosed({ status }: { status: "EXPIRED" | "CANCELLED" }) {
  const expired = status === "EXPIRED";
  return (
    <>
      <Notice title={expired ? "This booking has expired" : "This booking was cancelled"}>
        <p className="mb-2">
          <BookingStatusBadge status={status} />
        </p>
        <p>
          {expired
            ? "Its 10-minute hold ended before the payment was confirmed, so the seats were released and there is no e-ticket. Please search again to make a new booking."
            : "It was cancelled, so it is no longer valid and there is no e-ticket. You can still find it in your flight bookings."}
        </p>
      </Notice>
      <Link
        href={expired ? SEARCH_HREF : MY_BOOKINGS_HREF}
        className={buttonVariants({ className: "self-start" })}
      >
        {expired ? "Search flights" : "My flight bookings"}
      </Link>
    </>
  );
}

/** 404 / 403 / 400: unknown id or someone else's booking. Shows nothing about the booking. */
export function BookingNotFound() {
  return (
    <>
      <Notice title="We couldn't find this booking">
        <p>Check the link, or open the booking from your list of flight bookings.</p>
      </Notice>
      <Link href={MY_BOOKINGS_HREF} className={buttonVariants({ className: "self-start" })}>
        My flight bookings
      </Link>
    </>
  );
}
