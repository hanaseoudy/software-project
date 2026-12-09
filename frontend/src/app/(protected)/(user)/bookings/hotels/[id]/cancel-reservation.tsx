"use client";

// HTL-21 (HTL-10, PAY-03, GEN-03): "Cancel reservation" on /bookings/hotels/[id]. The whole
// reservation only (no partial cancellation), before the check-in date.
// 1. "Cancel reservation" asks GET /api/hotel-bookings/:id/cancellation-quote for the refund the
//    hotel's tiers give on the full total, and shows it.
// 2. Only the shared confirm dialog's button (GEN-03) sends POST /api/hotel-bookings/:id/cancel
//    with the refund that was shown (expectedRefundAmount). If the refund changed meanwhile the
//    backend answers 409; the panel then shows the new quote so the guest can review it again.
//    The backend also uses 409 for other reasons (already cancelled, check-in reached), so after a
//    409 a fresh quote is loaded and compared with the one shown, instead of reading the message.
// 3. On success a toast says what happens to the money and the page reloads its server data, so
//    the reservation shows as Cancelled with its refund status (PAY-03).

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";

import { ConfirmDialog } from "@/components/dialogs";
import { ErrorState, Spinner, useToast } from "@/components/feedback";
import { Button } from "@/components/ui/button";
import { apiFetch, isApiError } from "@/lib/api";
import { formatMoney } from "@/lib/format";

import {
  reservationPath,
  type ReservationCancellationQuote,
  type ReservationCancellationResult,
} from "./reservation-details-data";

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

function refundSentence(quote: ReservationCancellationQuote): string {
  const total = formatMoney(quote.totalPrice, quote.currency);
  if (quote.refundAmount <= 0) return `You get no refund on your total of ${total}.`;
  return `You get ${formatMoney(quote.refundAmount, quote.currency)} back: ${quote.refundPercentage}% of your total of ${total}.`;
}

function tierSentence(quote: ReservationCancellationQuote): string {
  const days = `Check-in is in ${plural(quote.daysBeforeCheckIn, "day", "days")}`;
  if (!quote.appliedTier) return `${days}, so no refund tier of the hotel applies.`;
  return `${days}; the hotel refunds ${quote.appliedTier.refundPercentage}% when you cancel ${plural(quote.appliedTier.daysBeforeCheckIn, "day", "days")} or more before check-in.`;
}

function successMessage(result: ReservationCancellationResult): string {
  if (result.refundError) return `Your reservation is cancelled, but the refund could not be started: ${result.refundError}`;
  if (!result.refund) return "Your reservation is cancelled. There is no refund under the hotel's policy.";
  return `Your reservation is cancelled. A refund of ${formatMoney(result.refund.amount, result.refund.currency)} has been requested.`;
}

export function CancelReservation({ reservationId }: { reservationId: string }) {
  const router = useRouter();
  const toast = useToast();
  const [quote, setQuote] = useState<ReservationCancellationQuote | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const inFlight = useRef(false);

  async function loadQuote() {
    if (inFlight.current) return;
    inFlight.current = true;
    setLoading(true);
    setError(null);
    try {
      setQuote(await apiFetch<ReservationCancellationQuote>(`${reservationPath(reservationId)}/cancellation-quote`));
    } catch (caught) {
      setError(caught);
    } finally {
      inFlight.current = false;
      setLoading(false);
    }
  }

  /** The current quote, or null if the reservation can no longer be cancelled. */
  async function freshQuote(): Promise<ReservationCancellationQuote | null> {
    try {
      return await apiFetch<ReservationCancellationQuote>(`${reservationPath(reservationId)}/cancellation-quote`);
    } catch {
      return null;
    }
  }

  async function cancel(shown: ReservationCancellationQuote) {
    let result: ReservationCancellationResult;
    try {
      result = await apiFetch<ReservationCancellationResult>(`${reservationPath(reservationId)}/cancel`, {
        method: "POST",
        json: { expectedRefundAmount: shown.refundAmount },
      });
    } catch (caught) {
      if (isApiError(caught) && caught.status === 409) {
        const fresh = await freshQuote();
        // The refund changed since the quote (e.g. a tier boundary passed): show the new one.
        if (fresh && fresh.refundAmount !== shown.refundAmount) {
          setNotice("The refund has changed since you opened it. Please check the new amount and confirm again.");
          setQuote(fresh);
          return;
        }
      }
      throw caught; // the dialog stays open and shows the message
    }
    toast.success(successMessage(result), { duration: result.refundError ? 0 : undefined });
    setQuote(null);
    router.refresh();
  }

  return (
    <section
      aria-labelledby="cancel-heading"
      className="flex flex-col gap-3 rounded-base border-2 border-border bg-background p-4 shadow-shadow"
    >
      <h2 id="cancel-heading" className="text-2xl">
        Cancel this reservation
      </h2>
      {notice && (
        <p role="alert" className="text-sm font-heading text-main">
          {notice}
        </p>
      )}
      {!quote && (
        <>
          <p className="text-sm">
            You can cancel the whole reservation before the check-in date. We show you the refund from the hotel&apos;s
            cancellation policy before you confirm.
          </p>
          <div className="flex flex-wrap items-center gap-3">
            <Button variant="secondary" onClick={() => void loadQuote()} disabled={loading}>
              {loading && <Spinner />}
              Cancel reservation
            </Button>
            <span role="status" className="text-sm">
              {loading ? "Checking your refund…" : ""}
            </span>
          </div>
        </>
      )}

      {quote && (
        <div className="flex flex-col gap-3">
          <div className="flex flex-col gap-1 rounded-base border-2 border-border bg-mustard p-4 text-foreground">
            <p className="font-heading">Refund if you cancel now</p>
            <p className="font-display text-2xl tabular-nums">{formatMoney(quote.refundAmount, quote.currency)}</p>
            <p className="text-sm">{refundSentence(quote)}</p>
            <p className="text-sm">{tierSentence(quote)}</p>
          </div>
          <div className="flex flex-col gap-3 sm:flex-row">
            <ConfirmDialog
              trigger={<Button>Cancel reservation</Button>}
              title="Cancel this reservation?"
              description={`All rooms of this reservation will be released and this can't be undone. ${refundSentence(quote)}`}
              confirmLabel="Yes, cancel reservation"
              dismissLabel="Keep reservation"
              pendingLabel="Cancelling your reservation…"
              onConfirm={() => cancel(quote)}
            />
            <Button
              variant="secondary"
              onClick={() => {
                setQuote(null);
                setNotice(null);
              }}
            >
              Keep reservation
            </Button>
          </div>
        </div>
      )}

      {error !== null && <ErrorState title="We couldn't check your refund" error={error} hideBack />}
    </section>
  );
}
