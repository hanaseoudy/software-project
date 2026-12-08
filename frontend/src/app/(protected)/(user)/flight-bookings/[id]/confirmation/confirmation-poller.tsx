"use client";

// FLT-23 / PAY-01: the booking is confirmed by the Stripe webhook, which can arrive a moment
// after the card form opens this page. While the real status (GET :id/summary) is Pending
// Payment, or Confirmed without its booking reference yet, check again every 3 seconds, one
// request at a time, for at most 60 seconds. Stop on Confirmed (show the booking), Expired,
// Cancelled or an error, and when the page is left. After the limit, say the payment is still
// being processed and offer "Check again". Never show a confirmation that the backend has not given.

import { useEffect, useState } from "react";
import Link from "next/link";
import { RotateCw } from "lucide-react";

import { ErrorState, Spinner } from "@/components/feedback";
import { Button, buttonVariants } from "@/components/ui/button";
import { apiFetch } from "@/lib/api";

import { checkBooking, CONFIRMATION_POLLING, isMissingBooking, type BookingCheck } from "./confirmation-data";
import { BookingClosed, BookingConfirmation, BookingNotFound, MY_BOOKINGS_HREF, Notice } from "./confirmation-views";

type PollState = BookingCheck | { kind: "timeout" };

export function ConfirmationPoller({ bookingId }: { bookingId: string }) {
  const [state, setState] = useState<PollState>({ kind: "waiting" });
  // Each round is one bounded polling run; "Check again" starts a new one.
  const [round, setRound] = useState(0);

  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const deadline = Date.now() + CONFIRMATION_POLLING.timeoutMs;

    async function check() {
      const result = await checkBooking(apiFetch, bookingId);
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
  }, [bookingId, round]);

  function checkAgain() {
    setState({ kind: "waiting" });
    setRound((current) => current + 1);
  }

  switch (state.kind) {
    case "confirmed":
      return <BookingConfirmation booking={state.booking} />;
    case "closed":
      return <BookingClosed status={state.status} />;
    case "error":
      if (isMissingBooking(state.error)) return <BookingNotFound />;
      return <ErrorState title="We couldn't check your booking" error={state.error} onRetry={checkAgain} hideBack />;
    case "timeout":
      return (
        <div role="status" className="flex flex-col gap-4">
          <Notice title="Your payment is still being processed">
            <p>
              We haven&apos;t received the payment confirmation yet. Your booking will be confirmed as soon as it
              arrives, and you will get a notification. Check again in a moment.
            </p>
          </Notice>
          <div className="flex flex-wrap gap-3">
            <Button onClick={checkAgain}>
              <RotateCw aria-hidden="true" />
              Check again
            </Button>
            <Link href={MY_BOOKINGS_HREF} className={buttonVariants({ variant: "secondary" })}>
              My flight bookings
            </Link>
          </div>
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
