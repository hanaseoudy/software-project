// HTL-6 (HTL-17): what /hotel-bookings/[id]/confirmation shows. Used by the page (server) and by
// <ConfirmationPoller /> (browser) once the payment is confirmed. Hotels have no e-ticket (FLT-23
// is flights only).

import Link from "next/link";

import { BookingStatusBadge } from "@/components/shared/booking-status-badge";
import { buttonVariants } from "@/components/ui/button";
import { formatAirportDate, formatMoney } from "@/lib/format";

import { plural, type ConfirmedReservation, type HotelReservation } from "./reservation-data";

export const SEARCH_HREF = "/hotels";

/**
 * Check-in and check-out are calendar days ("2026-12-20", the backend's UTC day), so they are
 * formatted in UTC with the shared formatter: "Sun 20 Dec 2026" on the server and in every browser.
 */
const formatStayDay = (day: string) => formatAirportDate(day, "UTC");

const guests = (adults: number, children: number) =>
  children > 0 ? `${plural(adults, "adult", "adults")}, ${plural(children, "child", "children")}` : plural(adults, "adult", "adults");

export function ConfirmationShell({ children }: { children: React.ReactNode }) {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-4 py-10">
      <h1 className="text-3xl sm:text-4xl">Your hotel reservation</h1>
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

const searchLink = (
  <Link href={SEARCH_HREF} className={buttonVariants({ className: "self-start" })}>
    Search hotels
  </Link>
);

export function ReservationConfirmation({ reservation }: { reservation: ConfirmedReservation }) {
  const hotelName = reservation.hotel.name ?? "Your hotel";
  return (
    <div className="flex flex-col gap-6">
      <section
        aria-labelledby="booking-reference"
        className="flex flex-col gap-3 rounded-base border-2 border-border bg-secondary-background p-4 text-foreground shadow-shadow"
      >
        <h2 className="font-display text-xl">Reservation confirmed</h2>
        <p className="flex flex-col gap-1">
          <span id="booking-reference" className="text-sm">
            Booking reference
          </span>
          <span className="font-display text-3xl [overflow-wrap:anywhere]">{reservation.bookingReference}</span>
        </p>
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
          {reservation.hotel.address && <p className="text-sm [overflow-wrap:anywhere]">{reservation.hotel.address}</p>}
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
          {plural(reservation.rooms.length, "Room", "Rooms")}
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
          <dt className="font-heading">Total paid</dt>
          <dd className="font-display text-2xl tabular-nums">{formatMoney(reservation.totalPrice, reservation.currency)}</dd>
        </dl>
      </section>

      {searchLink}
    </div>
  );
}

/** GEN-11: Cancelled. */
export function ReservationCancelled({ reservation }: { reservation: HotelReservation }) {
  return (
    <>
      <Notice title="This reservation was cancelled">
        <p className="mb-2">
          <BookingStatusBadge status={reservation.status} />
        </p>
        <p>
          {reservation.bookingReference ? `Reservation ${reservation.bookingReference} ` : "It "}
          was cancelled, so it is no longer valid.
        </p>
      </Notice>
      {searchLink}
    </>
  );
}

/** 404 / 403 / 400: unknown id, another guest's reservation, or an expired hold. Shows nothing about it. */
export function ReservationUnavailable() {
  return (
    <>
      <Notice title="This reservation is not available">
        <p>
          We couldn&apos;t find this reservation. If its 10-minute hold ended before the payment was confirmed, it has
          expired and the rooms were released. Please search again to make a new booking.
        </p>
      </Notice>
      {searchLink}
    </>
  );
}
