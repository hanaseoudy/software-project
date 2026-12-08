// HTL-20: one reservation card: reference, hotel, rooms, dates, guests, total and status, with a
// link to the reservation's full details (/bookings/hotels/[id], GET /api/hotel-bookings/:id).

import { ArrowRight } from "lucide-react";
import Link from "next/link";

import { BookingStatusBadge } from "@/components/shared/booking-status-badge";
import { buttonVariants } from "@/components/ui/button";
import { formatMoney } from "@/lib/format";

import { formatStayDay, LIST_HREF, plural, type ReservationRoom, type ReservationSummary } from "./reservations-data";

const roomLabel = (room: ReservationRoom) =>
  [room.roomNumber && `Room ${room.roomNumber}`, room.type].filter(Boolean).join(" · ") || "Room";

export function ReservationCard({ reservation }: { reservation: ReservationSummary }) {
  const hotelName = reservation.hotel.name ?? "Hotel";
  const reference = reservation.bookingReference;
  const guests =
    reservation.children > 0
      ? `${plural(reservation.adults, "adult", "adults")}, ${plural(reservation.children, "child", "children")}`
      : plural(reservation.adults, "adult", "adults");

  return (
    <article className="flex flex-col gap-3 rounded-base border-2 border-border bg-secondary-background p-4 text-foreground shadow-shadow">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <h2 className="font-display text-xl [overflow-wrap:anywhere]">{hotelName}</h2>
        <BookingStatusBadge status={reservation.status} />
      </div>
      <p className="text-sm">
        Reference <span className="font-heading">{reference ?? "not ready yet"}</span>
      </p>
      <dl className="grid gap-x-4 gap-y-1 text-sm sm:grid-cols-[auto_1fr]">
        <dt className="font-heading">Dates</dt>
        <dd>
          {formatStayDay(reservation.checkIn)} to {formatStayDay(reservation.checkOut)} ·{" "}
          {plural(reservation.nights, "night", "nights")}
        </dd>
        <dt className="font-heading">{plural(reservation.rooms.length, "Room", "Rooms")}</dt>
        <dd className="[overflow-wrap:anywhere]">{reservation.rooms.map(roomLabel).join(", ")}</dd>
        <dt className="font-heading">Guests</dt>
        <dd>{guests}</dd>
        <dt className="font-heading">Total</dt>
        <dd className="tabular-nums">{formatMoney(reservation.totalPrice, reservation.currency)}</dd>
      </dl>
      <Link
        href={`${LIST_HREF}/${encodeURIComponent(reservation.id)}`}
        className={buttonVariants({ variant: "secondary", className: "self-start" })}
      >
        View details
        <span className="sr-only"> of reservation {reference ?? `at ${hotelName}`}</span>
        <ArrowRight aria-hidden="true" />
      </Link>
    </article>
  );
}
