// FLT-8 (FLT-25, FLT-26, PAY-03): what /bookings/flights/[id] shows for one of the user's
// flight bookings. Rendered on the server; the e-ticket button and the cancel panel are the only
// client parts.

import Link from "next/link";

import { RefundStatusBadge } from "@/components/payments/refund-status-badge";
import { BookingStatusBadge } from "@/components/shared/booking-status-badge";
import { buttonVariants } from "@/components/ui/button";
import { formatAirportDateTime, formatMoney } from "@/lib/format";

import { humanize, type ConfirmationAirport } from "../../../flight-bookings/[id]/confirmation/confirmation-data";
import { Notice } from "../../../flight-bookings/[id]/confirmation/confirmation-views";
import { ETicketButton } from "../../../flight-bookings/[id]/confirmation/e-ticket-button";
import {
  canCancel,
  hasDeparted,
  hasETicket,
  LIST_HREF,
  type BookingRefund,
  type FlightBookingDetails,
} from "./booking-details-data";
import { CancelBooking } from "./cancel-booking";

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

function airportLabel(airport: ConfirmationAirport) {
  return `${airport.name} (${airport.iataCode}), ${airport.city}`;
}

/** PAY-03: the refund of a cancelled booking and its status (Pending, Refunded, Failed). */
function RefundSection({ refund }: { refund: BookingRefund }) {
  return (
    <section aria-labelledby="refund-heading" className="flex flex-col gap-2">
      <h2 id="refund-heading" className="text-2xl">
        Refund
      </h2>
      <p>
        <RefundStatusBadge status={refund.status} amount={refund.amount} currency={refund.currency} />
      </p>
      <p className="text-sm">
        {refund.status === "pending" && "Your refund has been requested and is being processed."}
        {refund.status === "refunded" && "Your refund has been processed to the card you paid with."}
        {refund.status === "failed" && "Your refund could not be processed. Please contact support."}
      </p>
    </section>
  );
}

export function FlightBookingDetailsView({ booking, now = new Date() }: { booking: FlightBookingDetails; now?: Date }) {
  const departed = hasDeparted(booking, now);
  return (
    <div className="flex flex-col gap-6">
      <section
        aria-labelledby="booking-heading"
        className="flex flex-col gap-3 rounded-base border-2 border-border bg-secondary-background p-4 text-foreground shadow-shadow"
      >
        <h2 id="booking-heading" className="flex flex-col gap-1">
          <span className="text-sm font-base">Booking reference</span>
          <span className="font-display text-3xl [overflow-wrap:anywhere]">
            {booking.bookingReference ?? "Not issued yet"}
          </span>
        </h2>
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <BookingStatusBadge status={booking.status} />
          <span>
            {humanize(booking.tripType)} · {humanize(booking.cabinClass)} ·{" "}
            {plural(booking.passengers.length, "passenger", "passengers")}
          </span>
        </div>
        {hasETicket(booking) && (
          <ETicketButton bookingId={booking.bookingId} bookingReference={booking.bookingReference as string} />
        )}
      </section>

      <section aria-labelledby="flights-heading" className="flex flex-col gap-3">
        <h2 id="flights-heading" className="text-2xl">
          Flights
        </h2>
        <ul className="flex flex-col gap-3">
          {booking.flights.map((flight) => (
            <li
              key={flight.segment}
              className="flex flex-col gap-2 rounded-base border-2 border-border bg-background p-4 shadow-shadow"
            >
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
            <li key={index} className="flex flex-col gap-1 rounded-base border-2 border-border bg-background p-3">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <span className="font-heading [overflow-wrap:anywhere]">
                  {passenger.firstName} {passenger.lastName}
                </span>
                <span className="text-sm">
                  {humanize(passenger.type)} · {plural(passenger.baggage.length, "bag", "bags")}
                  {passenger.extraBags > 0 && ` (${passenger.extraBags} extra)`}
                </span>
              </div>
              {passenger.documentType && passenger.documentNumber && (
                <span className="text-sm [overflow-wrap:anywhere]">
                  {humanize(passenger.documentType)} {passenger.documentNumber}
                </span>
              )}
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
            <dt className="font-heading">Total</dt>
            <dd className="font-display text-2xl tabular-nums">
              {formatMoney(booking.pricing.total, booking.pricing.currency)}
            </dd>
          </div>
        </dl>
      </section>

      {booking.refund && <RefundSection refund={booking.refund} />}

      {canCancel(booking, now) && <CancelBooking bookingId={booking.bookingId} />}
      {booking.status === "CONFIRMED" && departed && (
        <Notice title="Cancellation is closed">
          <p>This flight has already departed, so the booking can no longer be cancelled.</p>
        </Notice>
      )}

      <div className="flex flex-wrap gap-3">
        {canCancel(booking, now) && (
          <Link
            href={`${LIST_HREF}/${encodeURIComponent(booking.bookingId)}/change`}
            className={buttonVariants({ variant: "secondary" })}
          >
            Change flight
          </Link>
        )}
        <Link href={LIST_HREF} className={buttonVariants({ variant: "secondary" })}>
          My flight bookings
        </Link>
      </div>
    </div>
  );
}
