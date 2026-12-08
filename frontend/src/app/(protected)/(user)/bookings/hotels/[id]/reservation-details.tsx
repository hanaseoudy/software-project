// HTL-8 (HTL-20, HTL-21, HTL-23, PAY-03): what /bookings/hotels/[id] shows for one of the user's
// hotel reservations. Rendered on the server; the cancel panel and the review panel are the only
// client parts.

import Link from "next/link";

import { RefundStatusBadge, type Refund } from "@/components/payments/refund-status-badge";
import { BookingStatusBadge } from "@/components/shared/booking-status-badge";
import { buttonVariants } from "@/components/ui/button";
import { formatAirportDate, formatMoney } from "@/lib/format";

import { plural } from "../../../hotel-bookings/[id]/confirmation/reservation-data";
import { Notice } from "../../../hotel-bookings/[id]/confirmation/reservation-views";
import { CancelReservation } from "./cancel-reservation";
import { canCancel, canReview, LIST_HREF, type ReservationDetails } from "./reservation-details-data";
import { ReviewPanel } from "./review-panel";

/** Check-in and check-out are calendar days (the backend's UTC day), formatted in UTC. */
const formatStayDay = (day: string) => formatAirportDate(day, "UTC");

const guests = (adults: number, children: number) =>
  children > 0
    ? `${plural(adults, "adult", "adults")}, ${plural(children, "child", "children")}`
    : plural(adults, "adult", "adults");

/** PAY-03: the refund of a cancelled reservation and its status (Pending, Refunded, Failed). */
function RefundSection({ refund }: { refund: Refund }) {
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

export function ReservationDetailsView({
  reservation,
  now = new Date(),
}: {
  reservation: ReservationDetails;
  now?: Date;
}) {
  const hotelName = reservation.hotel.name ?? "Your hotel";
  return (
    <div className="flex flex-col gap-6">
      <section
        aria-labelledby="reservation-heading"
        className="flex flex-col gap-3 rounded-base border-2 border-border bg-secondary-background p-4 text-foreground shadow-shadow"
      >
        <h2 id="reservation-heading" className="flex flex-col gap-1">
          <span className="text-sm font-base">Booking reference</span>
          <span className="font-display text-3xl [overflow-wrap:anywhere]">
            {reservation.bookingReference ?? "Not issued yet"}
          </span>
        </h2>
        <p>
          <BookingStatusBadge status={reservation.status} />
        </p>
      </section>

      <section aria-labelledby="stay-heading" className="flex flex-col gap-3">
        <h2 id="stay-heading" className="text-2xl">
          Your stay
        </h2>
        <div className="flex flex-col gap-1">
          <p className="font-heading [overflow-wrap:anywhere]">{hotelName}</p>
          {reservation.hotel.address && (
            <p className="text-sm [overflow-wrap:anywhere]">{reservation.hotel.address}</p>
          )}
        </div>
        <dl className="grid gap-x-4 gap-y-1 text-sm sm:grid-cols-[auto_1fr]">
          <dt className="font-heading">Check-in</dt>
          <dd>{formatStayDay(reservation.checkIn)}</dd>
          <dt className="font-heading">Check-out</dt>
          <dd>{formatStayDay(reservation.checkOut)}</dd>
          <dt className="font-heading">Length</dt>
          <dd>{plural(reservation.nights, "night", "nights")}</dd>
          <dt className="font-heading">Guests</dt>
          <dd>{guests(reservation.adults, reservation.children)}</dd>
        </dl>
      </section>

      <section aria-labelledby="rooms-heading" className="flex flex-col gap-3">
        <h2 id="rooms-heading" className="text-2xl">
          {reservation.rooms.length === 1 ? "Room" : "Rooms"}
        </h2>
        <ul className="flex flex-col gap-2">
          {reservation.rooms.map((room) => (
            <li
              key={room.roomId}
              className="flex flex-wrap items-baseline justify-between gap-2 rounded-base border-2 border-border bg-background p-3"
            >
              <span className="flex flex-col">
                <span className="font-heading [overflow-wrap:anywhere]">
                  {[room.roomNumber && `Room ${room.roomNumber}`, room.type].filter(Boolean).join(" · ") || "Room"}
                </span>
                <span className="text-sm">{guests(room.adults, room.children)}</span>
              </span>
              <span className="text-sm tabular-nums">
                {formatMoney(room.pricePerNight, reservation.currency)} per night
              </span>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="payment-heading" className="flex flex-col gap-3">
        <h2 id="payment-heading" className="text-2xl">
          Payment
        </h2>
        <dl className="flex flex-wrap items-baseline justify-between gap-2 rounded-base border-2 border-border bg-mustard p-4 text-foreground">
          <dt className="font-heading">Total</dt>
          <dd className="font-display text-2xl tabular-nums">
            {formatMoney(reservation.totalPrice, reservation.currency)}
          </dd>
        </dl>
      </section>

      {reservation.refund && <RefundSection refund={reservation.refund} />}

      {canCancel(reservation, now) && <CancelReservation reservationId={reservation.id} />}
      {reservation.status === "CONFIRMED" && !canCancel(reservation, now) && (
        <Notice title="Cancellation is closed">
          <p>The check-in date has been reached, so this reservation can no longer be cancelled.</p>
        </Notice>
      )}

      {canReview(reservation) && (
        <ReviewPanel reservationId={reservation.id} initialReview={reservation.review ?? null} />
      )}

      <Link href={LIST_HREF} className={buttonVariants({ variant: "secondary", className: "self-start" })}>
        My hotel reservations
      </Link>
    </div>
  );
}
