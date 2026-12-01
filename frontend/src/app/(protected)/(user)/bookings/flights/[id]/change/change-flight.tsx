"use client";

// FLT-16 (FLT-27, optional): the user changes the flight(s) of their own CONFIRMED booking, to a
// flight on the same route and in the same cabin, after seeing the fare difference.
//   GET   /api/flight-bookings/:id                      the booking (status, cabin, flights, passengers)
//   GET   /api/flights/search                           other flights of a leg's route on a date
//   GET   /api/flight-bookings/:id/change-quote         { current, proposed, difference, outcome }
//   PATCH /api/flight-bookings/:id/change-flight        { confirm: true, outboundFlightId?, returnFlightId? }
//   GET   /api/flight-bookings/:id/changes/:changeId    status of a change waiting for its payment
// A same or lower fare is applied at once (a lower fare is refunded). A higher fare holds the new
// seats for 10 minutes and returns a Stripe clientSecret for the difference: the page shows the
// shared hold countdown and card form (<StripePresetPaymentForm />), then follows the change until
// the backend (the verified Stripe webhook) says COMPLETED, EXPIRED or FAILED. The backend stays
// the authority (GEN-13).

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";

import { ErrorState, LoadingState, Spinner, useToast } from "@/components/feedback";
import { FormField } from "@/components/forms";
import { HoldCountdown } from "@/components/payments/hold-countdown";
import { StripePresetPaymentForm } from "@/components/payments/stripe-card-form";
import { BookingStatusBadge } from "@/components/shared/booking-status-badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { apiFetch, isApiError, type FieldErrors } from "@/lib/api";
import { formatAirportDateTime, formatMoney } from "@/lib/format";

interface Airport {
  iataCode: string;
  name?: string;
  city?: string;
  timezone: string;
}

interface BookingLeg {
  segment: "OUTBOUND" | "RETURN";
  flightNumber: string;
  airlineName?: string;
  departureAirport: Airport;
  arrivalAirport: Airport;
  departureTime: string;
  arrivalTime: string;
}

export interface BookingData {
  bookingId: string;
  status: string;
  cabinClass: string;
  bookingReference?: string | null;
  flights: BookingLeg[];
  passengers: { type: string }[];
  pricing: { currency: string; total: number };
}

interface SearchCabin {
  cabinId: string;
  cabinClass: string;
  seatsRemaining: number;
  totalPrice: number;
}

export interface SearchFlight {
  _id: string;
  flightNumber: string;
  departureTime: string;
  arrivalTime: string;
  departureAirport: Airport;
  arrivalAirport: Airport;
  cabins: SearchCabin[];
}

export interface Quote {
  currency: string;
  current: { amount: number };
  proposed: { amount: number };
  difference: number;
  outcome: "NO_PAYMENT" | "PAY_DIFFERENCE" | "REFUND_DIFFERENCE";
}

interface ChangeResult {
  changeId?: string;
  status: string;
  difference: number;
  currency?: string;
  warning?: string;
  failureReason?: string;
  refund?: { amount: number; currency: string; status: string } | null;
}

/** PATCH change-flight for a higher fare: the new seats are held until the difference is paid. */
export interface PendingChange extends ChangeResult {
  changeId: string;
  status: "PENDING_PAYMENT";
  clientSecret: string;
  amountDue: number;
  expiresAt: string;
}

/** How often and how long to ask GET .../changes/:changeId after Stripe accepted the card. */
export const CHANGE_POLLING = { intervalMs: 2000, timeoutMs: 60_000 };

function isPending(result: ChangeResult): result is PendingChange {
  return result.status === "PENDING_PAYMENT" && typeof (result as PendingChange).clientSecret === "string";
}

type Segment = "OUTBOUND" | "RETURN";

const CABIN_LABELS: Record<string, string> = {
  ECONOMY: "Economy",
  PREMIUM_ECONOMY: "Premium Economy",
  BUSINESS: "Business",
  FIRST: "First",
};
const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** The search query for a leg: its own route and the booked party (FLT-12 passenger types). */
export function searchQuery(booking: BookingData, leg: BookingLeg, date: string): string {
  const count = (type: string) => booking.passengers.filter((p) => p.type === type).length;
  return new URLSearchParams({
    departureAirport: leg.departureAirport.iataCode,
    arrivalAirport: leg.arrivalAirport.iataCode,
    departureDate: date,
    adults: String(Math.max(1, count("ADULT"))),
    children: String(count("CHILD")),
    infants: String(count("INFANT")),
    cabinClass: booking.cabinClass,
  }).toString();
}

/** The change-quote and change-flight inputs: only the legs the user replaced. */
export function changeInput(chosen: Partial<Record<Segment, string>>) {
  return {
    ...(chosen.OUTBOUND ? { outboundFlightId: chosen.OUTBOUND } : {}),
    ...(chosen.RETURN ? { returnFlightId: chosen.RETURN } : {}),
  };
}

export function ChangeFlight({ bookingId }: { bookingId: string }) {
  const [booking, setBooking] = useState<BookingData | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [attempt, setAttempt] = useState(0);

  const reload = useCallback(() => {
    setError(null);
    setBooking(null);
    setAttempt((n) => n + 1);
  }, []);

  useEffect(() => {
    let cancelled = false;
    apiFetch<BookingData>(`/flight-bookings/${encodeURIComponent(bookingId)}`)
      .then((result) => !cancelled && setBooking(result))
      .catch((cause) => !cancelled && setError(cause ?? new Error("failed")));
    return () => {
      cancelled = true;
    };
  }, [bookingId, attempt]);

  if (error) return <ErrorState error={error} onRetry={reload} backHref="/bookings/flights" />;
  if (!booking) return <LoadingState label="Loading your booking" />;

  return (
    <>
      <div className="flex flex-col gap-2">
        <h1 className="text-3xl sm:text-4xl">Change your flight</h1>
        <p className="flex flex-wrap items-center gap-2">
          {booking.bookingReference ? `Booking ${booking.bookingReference}` : "Your booking"}
          <BookingStatusBadge status={booking.status} />
        </p>
      </div>
      {booking.status !== "CONFIRMED" ? (
        <Card role="status">
          <CardHeader>
            <CardTitle className="font-display text-xl">This booking cannot be changed</CardTitle>
            <CardDescription>Only a confirmed booking can be changed to another flight.</CardDescription>
          </CardHeader>
        </Card>
      ) : (
        <Changer booking={booking} bookingId={bookingId} />
      )}
      <div>
        <Link href="/bookings/flights" className={buttonVariants({ variant: "neutral" })}>
          Back to my bookings
        </Link>
      </div>
    </>
  );
}

function Changer({ booking, bookingId }: { booking: BookingData; bookingId: string }) {
  const toast = useToast();
  const [chosen, setChosen] = useState<Partial<Record<Segment, string>>>({});
  const [quote, setQuote] = useState<Quote | null>(null);
  const [quoteError, setQuoteError] = useState<string | null>(null);
  const [quoting, setQuoting] = useState(false);
  const [changing, setChanging] = useState(false);
  const [changeError, setChangeError] = useState<string | null>(null);
  const [result, setResult] = useState<ChangeResult | null>(null);
  const [pending, setPending] = useState<PendingChange | null>(null);

  function choose(segment: Segment, flightId: string | undefined) {
    setChosen((current) => {
      const next = { ...current };
      if (flightId) next[segment] = flightId;
      else delete next[segment];
      return next;
    });
    setQuote(null);
    setQuoteError(null);
  }

  async function getQuote() {
    if (quoting) return;
    setQuoting(true);
    setQuoteError(null);
    setQuote(null);
    try {
      const query = new URLSearchParams(changeInput(chosen)).toString();
      setQuote(await apiFetch<Quote>(`/flight-bookings/${encodeURIComponent(bookingId)}/change-quote?${query}`));
    } catch (cause) {
      setQuoteError(isApiError(cause) ? cause.message : "We couldn't get the new price. Please try again.");
    } finally {
      setQuoting(false);
    }
  }

  async function confirm() {
    if (changing || !quote) return;
    setChanging(true);
    setChangeError(null);
    try {
      const done = await apiFetch<ChangeResult>(`/flight-bookings/${encodeURIComponent(bookingId)}/change-flight`, {
        method: "PATCH",
        json: { confirm: true, ...changeInput(chosen) },
      });
      if (isPending(done)) {
        setPending(done);
        return;
      }
      toast.success("Flight changed");
      setResult(done);
    } catch (cause) {
      setChangeError(isApiError(cause) ? cause.message : "We couldn't change the flight. Please try again.");
    } finally {
      setChanging(false);
    }
  }

  if (pending && !result) {
    return (
      <PayDifference
        bookingId={bookingId}
        change={pending}
        onRestart={() => {
          setPending(null);
          setQuote(null);
        }}
        onCompleted={(done) => {
          toast.success("Flight changed");
          setResult(done);
        }}
      />
    );
  }

  if (result) {
    return (
      <Card role="status">
        <CardHeader>
          <CardTitle className="font-display text-xl">Your flight was changed</CardTitle>
          <CardDescription>
            {result.refund
              ? `The lower fare is refunded: ${formatMoney(result.refund.amount, result.refund.currency)} (${result.refund.status}).`
              : pending
                ? `You paid the fare difference of ${formatMoney(pending.amountDue, pending.currency ?? quote?.currency ?? "USD")}.`
                : "There is nothing more to pay."}
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          {result.warning && (
            <p role="alert" className="text-sm font-heading text-main">
              {result.warning}
            </p>
          )}
          <div>
            <Link href={`/bookings/flights/${encodeURIComponent(bookingId)}`} className={buttonVariants()}>
              View the booking
            </Link>
          </div>
        </CardContent>
      </Card>
    );
  }

  const hasChoice = Object.keys(chosen).length > 0;
  return (
    <>
      {booking.flights.map((leg) => (
        <LegCard
          key={leg.segment}
          booking={booking}
          leg={leg}
          chosenId={chosen[leg.segment]}
          onChoose={(flightId) => choose(leg.segment, flightId)}
        />
      ))}

      <Card>
        <CardHeader>
          <CardTitle className="font-display text-xl">New price</CardTitle>
          <CardDescription>
            Choose a new flight above, then check the fare difference before you confirm.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <div>
            <Button type="button" variant="secondary" disabled={!hasChoice || quoting} onClick={getQuote}>
              {quoting && <Spinner />}
              Check the new price
            </Button>
          </div>
          {quoteError && (
            <p role="alert" className="text-sm font-heading text-main">
              {quoteError}
            </p>
          )}
          {quote && (
            <div className="flex flex-col gap-2" aria-live="polite">
              <p>Current fare: {formatMoney(quote.current.amount, quote.currency)}</p>
              <p>New fare: {formatMoney(quote.proposed.amount, quote.currency)}</p>
              <p className="font-heading">
                {quote.outcome === "PAY_DIFFERENCE" &&
                  `You would pay ${formatMoney(quote.difference, quote.currency)} more.`}
                {quote.outcome === "REFUND_DIFFERENCE" &&
                  `You get ${formatMoney(-quote.difference, quote.currency)} back.`}
                {quote.outcome === "NO_PAYMENT" && "The fare is the same: nothing to pay or to get back."}
              </p>
              <div className="flex flex-col gap-3">
                {quote.outcome === "PAY_DIFFERENCE" && (
                  <p className="text-sm">
                    When you continue, the new seats are held for 10 minutes while you pay the difference by card. Your
                    booking changes only after the payment.
                  </p>
                )}
                {changeError && (
                  <p role="alert" className="text-sm font-heading text-main">
                    {changeError}
                  </p>
                )}
                <div>
                  <Button type="button" disabled={changing} onClick={confirm}>
                    {changing && <Spinner />}
                    {quote.outcome === "PAY_DIFFERENCE" ? "Continue to payment" : "Confirm the change"}
                  </Button>
                </div>
              </div>
            </div>
          )}
        </CardContent>
      </Card>
    </>
  );
}

type PayStep = "pay" | "confirming" | "slow" | "ended" | "failed" | "holdOver";

/** FLT-27 higher fare: pay the difference, then follow the change until the backend applies it. */
function PayDifference({
  bookingId,
  change,
  onCompleted,
  onRestart,
}: {
  bookingId: string;
  change: PendingChange;
  onCompleted: (result: ChangeResult) => void;
  /** Back to choosing a flight, after the change ended without being applied. */
  onRestart: () => void;
}) {
  const [step, setStep] = useState<PayStep>("pay");
  const [message, setMessage] = useState<string | null>(null);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const follow = useCallback(async () => {
    setStep("confirming");
    const path = `/flight-bookings/${encodeURIComponent(bookingId)}/changes/${encodeURIComponent(change.changeId)}`;
    const deadline = Date.now() + CHANGE_POLLING.timeoutMs;
    try {
      for (;;) {
        const current = await apiFetch<ChangeResult>(path);
        if (!mounted.current) return;
        if (current.status === "COMPLETED") return onCompleted(current);
        if (current.status === "EXPIRED" || current.status === "FAILED") {
          setMessage(current.failureReason ?? null);
          return setStep(current.status === "EXPIRED" ? "ended" : "failed");
        }
        if (Date.now() >= deadline) return setStep("slow");
        await new Promise((resolve) => setTimeout(resolve, CHANGE_POLLING.intervalMs));
        if (!mounted.current) return;
      }
    } catch (cause) {
      if (!mounted.current) return;
      setMessage(isApiError(cause) ? cause.message : "We couldn't check the change. Please try again.");
      setStep("slow");
    }
  }, [bookingId, change.changeId, onCompleted]);

  const currency = change.currency ?? "USD";
  return (
    <Card>
      <CardHeader>
        <CardTitle className="font-display text-xl">Pay the fare difference</CardTitle>
        <CardDescription>
          The new flight costs {formatMoney(change.amountDue, currency)} more. Your booking stays as it is until the
          payment is confirmed.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {step === "pay" && (
          <>
            <HoldCountdown holdExpiresAt={change.expiresAt} bookingType="flight" onExpire={() => setStep("holdOver")} />
            <StripePresetPaymentForm
              clientSecret={change.clientSecret}
              amount={change.amountDue}
              currency={currency}
              onPaid={() => void follow()}
            />
          </>
        )}
        {step === "confirming" && (
          <p role="status" className="flex items-center gap-2">
            <Spinner />
            Confirming your payment and changing the flight…
          </p>
        )}
        {step === "slow" && (
          <div className="flex flex-col gap-3">
            <p role="status">
              {message ??
                "Stripe accepted your card, but we haven't received the confirmation yet. You will not be charged twice."}
            </p>
            <div>
              <Button type="button" variant="secondary" onClick={() => void follow()}>
                Check again
              </Button>
            </div>
          </div>
        )}
        {(step === "holdOver" || step === "ended" || step === "failed") && (
          <div className="flex flex-col gap-3">
            <p role="alert" className="font-heading text-main">
              {step === "holdOver"
                ? "The 10 minutes to pay have ended, so the new seats were released. Your booking was not changed."
                : `Your booking was not changed${message ? ` (${message})` : ""}. Any amount taken from your card is refunded.`}
            </p>
            <div>
              <Button type="button" variant="secondary" onClick={onRestart}>
                Choose a flight again
              </Button>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function LegCard({
  booking,
  leg,
  chosenId,
  onChoose,
}: {
  booking: BookingData;
  leg: BookingLeg;
  chosenId: string | undefined;
  onChoose: (flightId: string | undefined) => void;
}) {
  const [date, setDate] = useState("");
  const [errors, setErrors] = useState<FieldErrors>({});
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [flights, setFlights] = useState<SearchFlight[] | null>(null);
  const title = leg.segment === "OUTBOUND" ? "Outbound flight" : "Return flight";
  const dep = leg.departureAirport;
  const arr = leg.arrivalAirport;

  async function search() {
    if (searching) return;
    setSearchError(null);
    if (!DAY.test(date)) {
      setErrors({ date: ["Choose the date of the new flight."] });
      return;
    }
    setErrors({});
    setSearching(true);
    try {
      const response = await apiFetch<{ outbound?: SearchFlight[] }>(`/flights/search?${searchQuery(booking, leg, date)}`);
      setFlights(response?.outbound ?? []);
    } catch (cause) {
      if (isApiError(cause) && Object.keys(cause.fieldErrors).length > 0) setErrors(cause.fieldErrors);
      else setSearchError(isApiError(cause) ? cause.message : "We couldn't search flights. Please try again.");
    } finally {
      setSearching(false);
    }
  }

  const cabin = CABIN_LABELS[booking.cabinClass] ?? booking.cabinClass;
  return (
    <Card>
      <CardHeader>
        <CardTitle className="font-display text-xl">{title}</CardTitle>
        <CardDescription>
          Now: {leg.flightNumber}, {dep.iataCode} to {arr.iataCode},{" "}
          {formatAirportDateTime(leg.departureTime, dep.timezone, { showZone: true })}. A new flight must fly the same
          route in the {cabin} cabin.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
          <FormField name="date" label={`${title}: date of the new flight`} errors={errors} className="sm:max-w-xs">
            {(props) => (
              <Input {...props} type="date" value={date} disabled={searching} onChange={(event) => setDate(event.target.value)} />
            )}
          </FormField>
          <Button type="button" variant="secondary" disabled={searching} onClick={search}>
            {searching && <Spinner />}
            {`Find ${leg.segment === "OUTBOUND" ? "outbound" : "return"} flights`}
          </Button>
        </div>
        {searchError && (
          <p role="alert" className="text-sm font-heading text-main">
            {searchError}
          </p>
        )}
        {flights && (
          <ul className="flex flex-col gap-3" aria-label={`${title} options`}>
            {flights.map((flight) => {
              const option = flight.cabins.find((c) => c.cabinClass === booking.cabinClass);
              if (!option) return null;
              const current = flight.flightNumber === leg.flightNumber && flight.departureTime === leg.departureTime;
              const selected = chosenId === flight._id;
              return (
                <li
                  key={flight._id}
                  className="flex flex-col gap-3 rounded-base border-2 border-border bg-secondary-background p-4 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="flex flex-col gap-1">
                    <p className="font-heading">
                      {flight.flightNumber}: {formatAirportDateTime(flight.departureTime, flight.departureAirport.timezone)}
                    </p>
                    <p className="text-sm">
                      {formatMoney(option.totalPrice, booking.pricing.currency)} for your passengers, {option.seatsRemaining}{" "}
                      {option.seatsRemaining === 1 ? "seat" : "seats"} left
                    </p>
                  </div>
                  {current ? (
                    <span className="text-sm font-heading">Your current flight</span>
                  ) : (
                    <Button
                      type="button"
                      variant={selected ? "default" : "secondary"}
                      aria-pressed={selected}
                      aria-label={`${selected ? "Selected" : "Choose"} ${flight.flightNumber}`}
                      onClick={() => onChoose(selected ? undefined : flight._id)}
                    >
                      {selected ? "Selected" : "Choose"}
                    </Button>
                  )}
                </li>
              );
            })}
            {flights.every((f) => !f.cabins.some((c) => c.cabinClass === booking.cabinClass)) && (
              <li className="text-sm">No flights found on this date in your cabin.</li>
            )}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
