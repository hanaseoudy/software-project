import type { Metadata } from "next";
import Link from "next/link";

import { SessionRecovery } from "@/components/auth";
import { ErrorState } from "@/components/feedback";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { isApiError, isUnauthorized } from "@/lib/api";
import { serverFetch } from "@/lib/api/server";
import { formatMoney } from "@/lib/format";

import { PayActions } from "./pay-actions";

// HTL-5 (PAY-01, HTL-18): /checkout/hotel/[id]/pay for registered users.
// Stripe Elements card form in test mode (shared <StripeCardForm />: POST /api/payments,
// POST /api/payments/:id/retry, GET /api/payments/:id), blocked until the hotel's policies
// are accepted (PAY-02), with retry on failure while the hold lasts (<HoldCountdown />).
// Dynamic SSR (PDF §9, user booking pages): the reservation is loaded on the server with
// GET /api/hotel-bookings/:id (only the caller's own); the card form is a client component.
// The backend stays the authority: it refuses a payment without accepted policies or after
// the hold, and confirms the reservation only from the verified Stripe webhook.
// Errors follow frontend/README.md "Errors in Server Components": no re-throw.
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Hotel checkout: payment",
};

/** GET /api/hotel-bookings/:id (the fields this page uses). */
interface HotelReservation {
  id: string;
  hotel: { name: string | null };
  rooms: unknown[];
  checkIn: string;
  checkOut: string;
  nights: number;
  totalPrice: number;
  currency: string;
  status: string;
  holdExpiresAt: string | null;
  policiesAcceptedAt: string | null;
}

const SEARCH_HREF = "/hotels";

function formatDay(value: string): string {
  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isNaN(date.getTime())
    ? value
    : date.toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
}

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

export default async function HotelCheckoutPayPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const summaryHref = `/checkout/hotel/${encodeURIComponent(id)}/summary`;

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
          backHref={`/checkout/hotel/${encodeURIComponent(id)}/pay`}
          backLabel="Try again"
        />
      </Shell>
    );
  }

  if (reservation.status === "CONFIRMED" || reservation.status === "COMPLETED") {
    return (
      <Shell>
        <Notice title="This reservation is already paid">
          Your payment went through and the reservation is confirmed. There is nothing more to pay.
        </Notice>
        {/* the same page <StripeCardForm /> opens after a successful payment (HTL-17) */}
        <Link href={`/hotel-bookings/${encodeURIComponent(reservation.id)}/confirmation`} className={buttonVariants({ className: "self-start" })}>
          View the confirmation
        </Link>
      </Shell>
    );
  }

  if (reservation.status !== "PENDING_PAYMENT" || !reservation.holdExpiresAt) {
    // GEN-11: Cancelled, or Expired (the 10-minute hold ended before payment)
    const cancelled = reservation.status === "CANCELLED";
    return (
      <Shell>
        <Notice title="This reservation can no longer be paid">
          {cancelled
            ? "It was cancelled, so there is nothing to pay."
            : "Its 10-minute hold ended before the payment was completed, so the rooms were released. Please search again to make a new booking."}
        </Notice>
        <Link href={SEARCH_HREF} className={buttonVariants({ className: "self-start" })}>
          Back to hotel search
        </Link>
      </Shell>
    );
  }

  if (!reservation.policiesAcceptedAt) {
    // PAY-02: payment is blocked until the hotel's policies are accepted
    return (
      <Shell>
        <Notice title="Accept the hotel's policies first">
          Before you can pay, please read the hotel&apos;s cancellation policy and check-in / check-out times and tick
          the box to accept them.
        </Notice>
        <Link href={summaryHref} className={buttonVariants({ className: "self-start" })}>
          Review and accept the policies
        </Link>
      </Shell>
    );
  }

  return (
    <Shell>
      <Card>
        <CardHeader>
          <CardTitle className="font-display text-xl [overflow-wrap:anywhere]">
            {reservation.hotel.name ?? "Your hotel"}
          </CardTitle>
          <CardDescription>
            {formatDay(reservation.checkIn)} to {formatDay(reservation.checkOut)} ·{" "}
            {plural(reservation.nights, "night", "nights")} · {plural(reservation.rooms.length, "room", "rooms")}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="flex flex-wrap items-baseline justify-between gap-2 rounded-base border-2 border-border bg-mustard p-4 text-foreground">
            <span className="font-heading">Total to pay</span>
            <span className="font-display text-2xl tabular-nums">{formatMoney(reservation.totalPrice, reservation.currency)}</span>
          </div>
        </CardContent>
      </Card>

      <PayActions reservationId={reservation.id} holdExpiresAt={reservation.holdExpiresAt} searchHref={SEARCH_HREF} />

      <p className="text-sm">
        <Link href={summaryHref} className="font-heading underline underline-offset-2">
          Back to the summary
        </Link>
      </p>
    </Shell>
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
        <h1 className="text-3xl sm:text-4xl">Pay for your reservation</h1>
        <p className="text-sm">Your rooms are held while you pay. Pay with a card before the time runs out.</p>
      </div>
      {children}
    </main>
  );
}
