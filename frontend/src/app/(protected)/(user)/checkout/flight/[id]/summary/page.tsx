import type { Metadata } from "next";
import Link from "next/link";

import { cabinLabel } from "@/app/(public)/flights/search-params";
import { SessionRecovery } from "@/components/auth";
import { ErrorState } from "@/components/feedback";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { isApiError, isUnauthorized } from "@/lib/api";
import { serverFetch } from "@/lib/api/server";
import { formatAirportDateTime, formatMoney } from "@/lib/format";

import {
  DOCUMENT_LABELS,
  FLIGHT_SEARCH_HREF,
  PASSENGER_TYPE_LABELS,
  formatBirthDate,
  formatMinutes,
  plural,
  type FlightBookingSummary,
} from "./flight-summary";
import { SummaryActions } from "./summary-actions";

// FLT-4 (FLT-21, FLT-22, PAY-02): /checkout/flight/[id]/summary for registered users.
// The booking summary (flights, passengers, baggage, total) from
// GET /api/flight-bookings/:id/summary, which returns only the caller's own booking, then the
// live part: the countdown from holdExpiresAt and the airline's cancellation and baggage
// policies with the required acceptance checkbox (GET/POST /api/bookings/flight/:id/...).
// Dynamic SSR (PDF §9, user booking pages) + client countdown and checkbox.
// Flight times are in each airport's local time (GEN-06).
// Errors follow frontend/README.md "Errors in Server Components": no re-throw.
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Flight checkout: summary",
};

export default async function FlightCheckoutSummaryPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;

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
    return (
      <Shell>
        <ErrorState
          title="We couldn't load your booking"
          message={isApiError(error) ? error.message : "Something went wrong. Please try again."}
          backHref={`/checkout/flight/${encodeURIComponent(id)}/summary`}
          backLabel="Try again"
        />
      </Shell>
    );
  }

  if (summary.status === "CONFIRMED" || summary.status === "COMPLETED") {
    return (
      <Shell>
        <Notice title="This booking is already paid">
          Your payment went through and the booking is confirmed. There is nothing more to do here.
        </Notice>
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

  const { pricing } = summary;

  return (
    <Shell>
      <Card>
        <CardHeader>
          <CardTitle className="font-display text-xl">
            {summary.tripType === "ROUND_TRIP" ? "Round trip" : "One way"} · {cabinLabel(summary.cabinClass)}
          </CardTitle>
          <CardDescription>{plural(summary.passengers.length, "passenger")}</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-6">
          <section aria-labelledby="flights-heading" className="flex flex-col gap-2">
            <h2 id="flights-heading" className="text-lg">
              {summary.flights.length === 1 ? "Flight" : "Flights"}
            </h2>
            <ul className="flex flex-col gap-2">
              {summary.flights.map((flight) => (
                <li key={flight.segment} className="flex flex-col gap-1 rounded-base border-2 border-border bg-background p-3 text-sm">
                  <span className="font-heading">
                    {flight.segment === "RETURN" ? "Return" : "Outbound"}: {flight.airlineName ? `${flight.airlineName} ` : ""}
                    {flight.flightNumber} · {flight.departureAirport.iataCode} to {flight.arrivalAirport.iataCode}
                  </span>
                  <span>
                    Departs {formatAirportDateTime(flight.departureTime, flight.departureAirport.timezone)} (
                    {flight.departureAirport.iataCode} time)
                  </span>
                  <span>
                    Arrives {formatAirportDateTime(flight.arrivalTime, flight.arrivalAirport.timezone)} (
                    {flight.arrivalAirport.iataCode} time) · {formatMinutes(flight.durationMinutes)}
                  </span>
                </li>
              ))}
            </ul>
          </section>

          <section aria-labelledby="passengers-heading" className="flex flex-col gap-2">
            <h2 id="passengers-heading" className="text-lg">
              Passengers and baggage
            </h2>
            <ul className="flex flex-col gap-2">
              {summary.passengers.map((p, index) => {
                const extra = p.baggage.filter((bag) => bag.isExtra);
                return (
                  <li key={index} className="flex flex-col gap-1 rounded-base border-2 border-border bg-background p-3 text-sm">
                    <span className="font-heading [overflow-wrap:anywhere]">
                      {p.firstName} {p.lastName} · {PASSENGER_TYPE_LABELS[p.type] ?? p.type}
                    </span>
                    <span>
                      Born {formatBirthDate(p.dateOfBirth)} · {DOCUMENT_LABELS[p.documentType] ?? p.documentType} {p.documentNumber}
                    </span>
                    <span>
                      {extra.length === 0
                        ? "No extra bags"
                        : `${plural(extra.length, "extra bag")}: ${extra.map((bag) => `${bag.weightKg} kg`).join(", ")}`}
                    </span>
                  </li>
                );
              })}
            </ul>
          </section>

          <dl className="flex flex-col gap-1 text-sm">
            <div className="flex justify-between gap-4">
              <dt>Fares</dt>
              <dd className="tabular-nums">{formatMoney(pricing.fareTotal, pricing.currency)}</dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt>Extra baggage ({plural(summary.baggage.extraBags, "bag")})</dt>
              <dd className="tabular-nums">{formatMoney(pricing.baggageFees, pricing.currency)}</dd>
            </div>
          </dl>
          <div className="flex flex-wrap items-baseline justify-between gap-2 rounded-base border-2 border-border bg-mustard p-4 text-foreground">
            <span className="font-heading">Total</span>
            <span className="font-display text-2xl tabular-nums">{formatMoney(pricing.total, pricing.currency)}</span>
          </div>
        </CardContent>
      </Card>

      <SummaryActions bookingId={summary.bookingId} holdExpiresAt={summary.holdExpiresAt} searchHref={FLIGHT_SEARCH_HREF} />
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
        <h1 className="text-3xl sm:text-4xl">Review your booking</h1>
        <p className="text-sm">Check the details and accept the airline&apos;s policies before you pay.</p>
      </div>
      {children}
    </main>
  );
}
