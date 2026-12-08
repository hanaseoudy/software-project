"use client";

// FLT-26 (FLT-09, PAY-03, GEN-03): "Cancel booking" on /bookings/flights/[id].
// 1. "Cancel booking" asks GET /api/flight-bookings/:id/cancellation-quote for the refund the
//    airline's tiers give now, and shows it.
// 2. "Cancel booking" in that panel opens the shared confirm dialog (GEN-03); only its confirm
//    button sends POST /api/flight-bookings/:id/cancel { confirm: true }.
// 3. On success a toast says what happens to the money and the page reloads its server data, so
//    the booking shows as Cancelled with its refund status (PAY-03).
// The backend checks the rules again (owner, Confirmed, before departure, 409 otherwise); its
// message is shown as is.

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";

import { ConfirmDialog } from "@/components/dialogs";
import { ErrorState, Spinner, useToast } from "@/components/feedback";
import { Button } from "@/components/ui/button";
import { apiFetch } from "@/lib/api";
import { formatMoney } from "@/lib/format";

import { detailsPath, type CancellationQuote, type CancellationResult } from "./booking-details-data";

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

/** "You get USD 60.00 back: 50% of the USD 120.00 you paid." */
function refundSentence(quote: CancellationQuote): string {
  if (quote.refundAmount <= 0) {
    return `You get no refund: the airline refunds 0% this close to departure (you paid ${formatMoney(quote.paidAmount, quote.currency)}).`;
  }
  return `You get ${formatMoney(quote.refundAmount, quote.currency)} back: ${quote.refundPercent}% of the ${formatMoney(quote.paidAmount, quote.currency)} you paid.`;
}

/** Which airline tier applies, e.g. "Your flight departs in 4 days; cancelling 3 or more days before departure refunds 50%." */
function tierSentence(quote: CancellationQuote): string | null {
  const { daysRemaining, daysBeforeDeparture, refundPercent } = quote.appliedPolicy;
  if (daysRemaining === undefined) return null;
  const departs = `Your flight departs in ${plural(daysRemaining, "day", "days")}`;
  if (daysBeforeDeparture === undefined) return `${departs}, so no refund tier of the airline applies.`;
  return `${departs}; the airline refunds ${refundPercent}% when you cancel ${plural(daysBeforeDeparture, "day", "days")} or more before departure.`;
}

function successMessage(result: CancellationResult): string {
  if (result.warning) return `Your booking is cancelled. ${result.warning}`;
  if (!result.refund) return "Your booking is cancelled. There is no refund under the airline's policy.";
  return `Your booking is cancelled. A refund of ${formatMoney(result.refund.amount, result.refund.currency)} has been requested.`;
}

export function CancelBooking({ bookingId }: { bookingId: string }) {
  const router = useRouter();
  const toast = useToast();
  const [quote, setQuote] = useState<CancellationQuote | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const inFlight = useRef(false);

  async function loadQuote() {
    if (inFlight.current) return;
    inFlight.current = true;
    setLoading(true);
    setError(null);
    try {
      setQuote(await apiFetch<CancellationQuote>(`${detailsPath(bookingId)}/cancellation-quote`));
    } catch (caught) {
      setError(caught);
    } finally {
      inFlight.current = false;
      setLoading(false);
    }
  }

  async function cancel() {
    // Throws on failure, so the dialog stays open and shows the backend message.
    const result = await apiFetch<CancellationResult>(`${detailsPath(bookingId)}/cancel`, {
      method: "POST",
      json: { confirm: true },
    });
    toast.success(successMessage(result), { duration: result.warning ? 0 : undefined });
    setQuote(null);
    router.refresh();
  }

  return (
    <section
      aria-labelledby="cancel-heading"
      className="flex flex-col gap-3 rounded-base border-2 border-border bg-background p-4 shadow-shadow"
    >
      <h2 id="cancel-heading" className="text-2xl">
        Cancel this booking
      </h2>
      {!quote && (
        <>
          <p className="text-sm">
            You can cancel any time before departure. We show you the refund from the airline&apos;s cancellation
            policy before you confirm.
          </p>
          <div className="flex flex-wrap items-center gap-3">
            <Button variant="secondary" onClick={() => void loadQuote()} disabled={loading}>
              {loading && <Spinner />}
              Cancel booking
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
            {tierSentence(quote) && <p className="text-sm">{tierSentence(quote)}</p>}
          </div>
          <div className="flex flex-col gap-3 sm:flex-row">
            <ConfirmDialog
              trigger={<Button>Cancel booking</Button>}
              title="Cancel this booking?"
              description={`Your seats will be released and this can't be undone. ${refundSentence(quote)}`}
              confirmLabel="Yes, cancel booking"
              dismissLabel="Keep booking"
              pendingLabel="Cancelling your booking…"
              onConfirm={cancel}
            />
            <Button variant="secondary" onClick={() => setQuote(null)}>
              Keep booking
            </Button>
          </div>
        </div>
      )}

      {error !== null && <ErrorState title="We couldn't check your refund" error={error} hideBack />}
    </section>
  );
}
