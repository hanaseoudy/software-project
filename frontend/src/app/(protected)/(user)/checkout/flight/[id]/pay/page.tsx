import type { Metadata } from "next";
import Link from "next/link";

import { cabinLabel } from "@/app/(public)/flights/search-params";
import { SessionRecovery } from "@/components/auth";
import { ErrorState } from "@/components/feedback";
import type { BookingPolicies } from "@/components/payments/policies-api";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { isApiError, isUnauthorized } from "@/lib/api";
import { serverFetch } from "@/lib/api/server";
import { formatMoney } from "@/lib/format";

import { FLIGHT_SEARCH_HREF, plural, type FlightBookingSummary } from "../summary/flight-summary";
import { PayActions } from "./pay-actions";

// FLT-5 (PAY-01, FLT-22): /checkout/flight/[id]/pay for registered users.
// Stripe Elements card form in test mode (shared <StripeCardForm />: POST /api/payments,
// POST /api/payments/:id/retry, GET /api/payments/:id), blocked until the airline's policies
// are accepted (PAY-02), with retry on failure while the hold lasts (<HoldCountdown />).
// Dynamic SSR (PDF §9, user booking pages): the booking is loaded on the server with
// GET /api/flight-bookings/:id/summary (only the caller's own), and whether the policies were
// accepted with GET /api/bookings/flight/:id/policies; the card form is a client component.
// Agreed decision: flights have their own summary and pay pages (not shared with hotels).
// The backend stays the authority: it refuses a payment without accepted policies or after the
// hold, and confirms the booking only from the verified Stripe webhook.
// Errors follow frontend/README.md "Errors in Server Components": no re-throw.
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Flight checkout: payment",
};

export default async function FlightCheckoutPayPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const summaryHref = `/checkout/flight/${encodeURIComponent(id)}/summary`;
  const retry = (title: string, error: unknown) => (
    <Shell>
      <ErrorState
        title={title}
        message={isApiError(error) ? error.message : "Something went wrong. Please try again."}
        backHref={`/checkout/flight/${encodeURIComponent(id)}/pay`}
        backLabel="Try again"
      />
    </Shell>
  );

  let summary: FlightBookingSummary;
  try {
    summary = await serverFetch<FlightBookingSummary>(`/flight-bookings/${encodeURIComponent(id)}/summary`);
  } catch (error) {
    if (isUnauthorized(error)) return <SessionRecovery />;
    if (isApiError(error) && (error.status === 404 || error.status === 400)) {
      return (
        <Shell>
          <Notice title="This booking is not available">
            We couldn&apos;t find this booking in your account. Please search again to make a new booking.
          </Notice>
          <Link href={FLIGHT_SEARCH_HREF} className={buttonVariants({ className: "self-start" })}>
            Back to flight search
          </Link>
        </Shell>
      );
    }
    return retry("We couldn't load your booking", error);
  }

  if (summary.status === "CONFIRMED" || summary.status === "COMPLETED") {
    return (
      <Shell>
        <Notice title="This booking is already paid">
          Your payment went through and the booking is confirmed. There is nothing more to pay.
        </Notice>
        {/* the same page <StripeCardForm /> opens after a successful payment (FLT-6) */}
        <Link href={`/flight-bookings/${encodeURIComponent(summary.bookingId)}/confirmation`} className={buttonVariants({ className: "self-start" })}>
          View the confirmation
        </Link>
      </Shell>
    );
  }

  if (!summary.canPay || !summary.holdExpiresAt) {
    // GEN-11 / FLT-22: Cancelled, or Expired (the 10-minute hold ended before payment).
    return (
      <Shell>
        <Notice title="This booking can no longer be paid">
          {summary.status === "CANCELLED"
            ? "It was cancelled, so there is nothing to pay."
            : "Its 10-minute hold ended before the payment was completed, so the seats were released. Please search again to make a new booking."}
        </Notice>
        <Link href={FLIGHT_SEARCH_HREF} className={buttonVariants({ className: "self-start" })}>
          Back to flight search
        </Link>
      </Shell>
    );
  }

  let policies: BookingPolicies;
  try {
    policies = await serverFetch<BookingPolicies>(`/bookings/flight/${encodeURIComponent(id)}/policies`);
  } catch (error) {
    if (isUnauthorized(error)) return <SessionRecovery />;
    return retry("We couldn't check the airline's policies", error);
  }

  if (!policies.accepted) {
    // PAY-02: payment is blocked until the airline's policies are accepted.
    return (
      <Shell>
        <Notice title="Accept the airline's policies first">
          Before you can pay, please read the airline&apos;s cancellation and baggage policies and tick the box to accept them.
        </Notice>
        <Link href={summaryHref} className={buttonVariants({ className: "self-start" })}>
          Review and accept the policies
        </Link>
      </Shell>
    );
  }

  const route = summary.flights[0] ? `${summary.flights[0].departureAirport.iataCode} to ${summary.flights[0].arrivalAirport.iataCode}` : "";

  return (
    <Shell>
      <Card>
        <CardHeader>
          <CardTitle className="font-display text-xl">
            {summary.flights.map((flight) => flight.flightNumber).join(" and ")}
            {route ? ` · ${route}` : ""}
          </CardTitle>
          <CardDescription>
            {summary.tripType === "ROUND_TRIP" ? "Round trip" : "One way"} · {cabinLabel(summary.cabinClass)} ·{" "}
            {plural(summary.passengers.length, "passenger")}
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="flex flex-wrap items-baseline justify-between gap-2 rounded-base border-2 border-border bg-mustard p-4 text-foreground">
            <span className="font-heading">Total to pay</span>
            <span className="font-display text-2xl tabular-nums">{formatMoney(summary.pricing.total, summary.pricing.currency)}</span>
          </div>
        </CardContent>
      </Card>

      <PayActions bookingId={summary.bookingId} holdExpiresAt={summary.holdExpiresAt} searchHref={FLIGHT_SEARCH_HREF} />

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
        <h1 className="text-3xl sm:text-4xl">Pay for your flight</h1>
        <p className="text-sm">Your seats are held while you pay. Pay with a card before the time runs out.</p>
      </div>
      {children}
    </main>
  );
}
