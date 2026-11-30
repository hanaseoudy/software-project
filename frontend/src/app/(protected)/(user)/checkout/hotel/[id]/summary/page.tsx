import type { Metadata } from "next";
import Link from "next/link";

import { SessionRecovery } from "@/components/auth";
import { ErrorState } from "@/components/feedback";
import type { BookingPolicies } from "@/components/payments/policies-api";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { isApiError, isUnauthorized } from "@/lib/api";
import { serverFetch } from "@/lib/api/server";
import { formatMoney } from "@/lib/format";

import { SummaryActions } from "./summary-actions";

// HTL-4 (PAY-02, HTL-18): /checkout/hotel/[id]/summary for registered users.
// The reservation summary (hotel, rooms, dates, guests, total) with the hotel's check-in /
// check-out times (HTL-09), then the hotel's policies with the required acceptance
// checkbox and the countdown from holdExpiresAt (client components).
// Dynamic SSR (PDF §9, user booking pages): the reservation is loaded on the server with
// GET /api/hotel-bookings/:id (there is no hotel-specific summary endpoint); the backend
// returns only the caller's own reservation. Errors follow frontend/README.md: no re-throw.
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Hotel checkout: summary",
};

/** GET /api/hotel-bookings/:id (the fields this page uses). */
interface HotelReservation {
  id: string;
  hotel: { id: string; name: string | null; address: string | null };
  rooms: { roomId: string; roomNumber: string | null; type: string | null; pricePerNight: number; adults: number; children: number }[];
  checkIn: string;
  checkOut: string;
  nights: number;
  adults: number;
  children: number;
  totalPrice: number;
  currency: string;
  status: string;
  holdExpiresAt: string | null;
}

const SEARCH_HREF = "/hotels";

function formatDay(value: string): string {
  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isNaN(date.getTime())
    ? value
    : date.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
}

function plural(count: number, one: string, many: string): string {
  return `${count} ${count === 1 ? one : many}`;
}

function guests(adults: number, children: number): string {
  return children > 0 ? `${plural(adults, "adult", "adults")}, ${plural(children, "child", "children")}` : plural(adults, "adult", "adults");
}

export default async function HotelCheckoutSummaryPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;

  let reservation: HotelReservation;
  try {
    reservation = await serverFetch<HotelReservation>(`/hotel-bookings/${encodeURIComponent(id)}`);
  } catch (error) {
    if (isUnauthorized(error)) return <SessionRecovery />;
    if (isApiError(error) && (error.status === 404 || error.status === 400)) {
      // not mine, unknown, or its hold already ended (an expired hold is not returned)
      return (
        <Shell>
          <Notice title="This reservation is not available">
            We couldn&apos;t find this reservation. Its 10-minute hold may have ended, so the rooms were released.
            Please search again to make a new booking.
          </Notice>
          <Link href={SEARCH_HREF} className={buttonVariants({ className: "self-start" })}>
            Back to hotel search
          </Link>
        </Shell>
      );
    }
    return (
      <Shell>
        <ErrorState
          title="We couldn't load your reservation"
          message={isApiError(error) ? error.message : "Something went wrong. Please try again."}
          backHref={`/checkout/hotel/${encodeURIComponent(id)}/summary`}
          backLabel="Try again"
        />
      </Shell>
    );
  }

  if (reservation.status !== "PENDING_PAYMENT" || !reservation.holdExpiresAt) {
    const paid = reservation.status === "CONFIRMED" || reservation.status === "COMPLETED";
    return (
      <Shell>
        <Notice title={paid ? "This reservation is already paid" : "This reservation can no longer be paid"}>
          {paid
            ? "Your payment went through and the reservation is confirmed. There is nothing more to do here."
            : "It was cancelled, so there is nothing to pay."}
        </Notice>
        <Link href={`/bookings/hotels/${encodeURIComponent(reservation.id)}`} className={buttonVariants({ className: "self-start" })}>
          View the reservation
        </Link>
      </Shell>
    );
  }

  // HTL-09: the hotel's standard check-in / check-out times (from the policies endpoint;
  // if it fails, the policies card below shows its own error and "Try again").
  let times: { checkIn: string; checkOut: string } | null = null;
  try {
    const result = await serverFetch<BookingPolicies>(`/bookings/hotel/${encodeURIComponent(id)}/policies`);
    if (result.policies.bookingType === "hotel") {
      times = { checkIn: result.policies.checkInTime ?? "", checkOut: result.policies.checkOutTime ?? "" };
    }
  } catch {
    times = null;
  }

  return (
    <Shell>
      <Card>
        <CardHeader>
          <CardTitle className="font-display text-xl [overflow-wrap:anywhere]">
            {reservation.hotel.name ?? "Your hotel"}
          </CardTitle>
          {reservation.hotel.address && <CardDescription>{reservation.hotel.address}</CardDescription>}
        </CardHeader>
        <CardContent className="flex flex-col gap-5">
          <dl className="grid gap-4 sm:grid-cols-2">
            <Detail label="Check-in">
              {formatDay(reservation.checkIn)}
              {times?.checkIn ? `, from ${times.checkIn}` : ""}
            </Detail>
            <Detail label="Check-out">
              {formatDay(reservation.checkOut)}
              {times?.checkOut ? `, by ${times.checkOut}` : ""}
            </Detail>
            <Detail label="Length of stay">{plural(reservation.nights, "night", "nights")}</Detail>
            <Detail label="Guests">{guests(reservation.adults, reservation.children)}</Detail>
          </dl>
          {!times?.checkIn && !times?.checkOut && (
            <p className="text-sm">
              The hotel&apos;s check-in and check-out times could not be loaded here. They are listed with the hotel
              policies below.
            </p>
          )}

          <section aria-labelledby="rooms-heading" className="flex flex-col gap-2">
            <h3 id="rooms-heading" className="text-base">
              {plural(reservation.rooms.length, "Room", "Rooms")}
            </h3>
            <ul className="flex flex-col gap-2">
              {reservation.rooms.map((room) => (
                <li
                  key={room.roomId}
                  className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 rounded-base border-2 border-border bg-background p-3 text-sm"
                >
                  <span className="font-heading">
                    {room.roomNumber ? `Room ${room.roomNumber}` : "Room"}
                    {room.type ? ` · ${room.type}` : ""}
                  </span>
                  <span>{guests(room.adults, room.children)}</span>
                  <span className="tabular-nums">{formatMoney(room.pricePerNight, reservation.currency)} per night</span>
                </li>
              ))}
            </ul>
          </section>

          <div className="flex flex-wrap items-baseline justify-between gap-2 rounded-base border-2 border-border bg-mustard p-4 text-foreground">
            <span className="font-heading">Total for {plural(reservation.nights, "night", "nights")}</span>
            <span className="font-display text-2xl tabular-nums">{formatMoney(reservation.totalPrice, reservation.currency)}</span>
          </div>
        </CardContent>
      </Card>

      <SummaryActions reservationId={reservation.id} holdExpiresAt={reservation.holdExpiresAt} searchHref={SEARCH_HREF} />
    </Shell>
  );
}

function Detail({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      <dt className="text-sm font-heading">{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

function Notice({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div role="status" className="flex flex-col gap-2 rounded-base border-2 border-border bg-secondary-background p-4 text-foreground shadow-shadow">
      <h2 className="font-display text-xl">{title}</h2>
      <p className="text-sm">{children}</p>
    </div>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-4 py-10">
      <div className="flex flex-col gap-1">
        <h1 className="text-3xl sm:text-4xl">Review your reservation</h1>
        <p className="text-sm">Check the details and accept the hotel&apos;s policies before you pay.</p>
      </div>
      {children}
    </main>
  );
}
