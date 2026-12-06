"use client";

// HTL-17 / PAY-01: the reservation is confirmed by the Stripe webhook, which can arrive a moment
// after the card form opens this page. While it is Pending Payment, or Confirmed without its
// booking reference yet, check GET /api/hotel-bookings/:id again every 3 seconds, one request at
// a time, for at most 60 seconds. Stop on a confirmed reservation, Cancelled, any error (a 404
// also covers a hold that expired) and when the page is left. After the limit, say the payment
// is still being processed and offer "Check again". Never show a confirmation the backend has
// not given.

import { RotateCw } from "lucide-react";
import { useEffect, useState } from "react";

import { ErrorState, Spinner } from "@/components/feedback";
import { Button } from "@/components/ui/button";
import { apiFetch } from "@/lib/api";

import { checkReservation, CONFIRMATION_POLLING, isUnavailable, type ReservationCheck } from "./reservation-data";
import { Notice, ReservationCancelled, ReservationConfirmation, ReservationUnavailable } from "./reservation-views";

type PollState = ReservationCheck | { kind: "timeout" };

export function ConfirmationPoller({ reservationId }: { reservationId: string }) {
  const [state, setState] = useState<PollState>({ kind: "waiting" });
  // Each round is one bounded polling run; "Check again" starts a new one.
  const [round, setRound] = useState(0);

  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const deadline = Date.now() + CONFIRMATION_POLLING.timeoutMs;

    async function check() {
      const result = await checkReservation(apiFetch, reservationId);
      if (cancelled) return;
      if (result.kind !== "waiting") {
        setState(result);
      } else if (Date.now() >= deadline) {
        setState({ kind: "timeout" });
      } else {
        timer = setTimeout(check, CONFIRMATION_POLLING.intervalMs);
      }
    }

    // The server has just checked, so the first round waits one interval; "Check again" checks at once.
    timer = setTimeout(check, round === 0 ? CONFIRMATION_POLLING.intervalMs : 0);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [reservationId, round]);

  function checkAgain() {
    setState({ kind: "waiting" });
    setRound((current) => current + 1);
  }

  switch (state.kind) {
    case "confirmed":
      return <ReservationConfirmation reservation={state.reservation} />;
    case "cancelled":
      return <ReservationCancelled reservation={state.reservation} />;
    case "error":
      if (isUnavailable(state.error)) return <ReservationUnavailable />;
      return <ErrorState title="We couldn't check your reservation" error={state.error} onRetry={checkAgain} hideBack />;
    case "timeout":
      return (
        <div role="status" className="flex flex-col gap-4">
          <Notice title="Your payment is still being processed">
            <p>
              We haven&apos;t received the payment confirmation yet. Your reservation will be confirmed as soon as it
              arrives, and you will get a notification. Check again in a moment.
            </p>
          </Notice>
          <Button onClick={checkAgain} className="self-start">
            <RotateCw aria-hidden="true" />
            Check again
          </Button>
        </div>
      );
    case "waiting":
      return (
        <div role="status" aria-live="polite">
          <Notice title="We're confirming your payment">
            <p className="flex items-center gap-2">
              <Spinner />
              This usually takes a few seconds. Please keep this page open.
            </p>
          </Notice>
        </div>
      );
  }
}
