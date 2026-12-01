"use client";

// HTL-5: the live part of the hotel payment page: the hold countdown (PAYC-2, HTL-18)
// and the shared Stripe card form (PAYC-1, PAY-01). On a card error the form offers
// "Try again" while the hold lasts; when the hold runs out the countdown shows the
// expiry message with a way back to hotel search and the card form is hidden (the
// backend also refuses a payment after the hold).

import { useState } from "react";

import { HoldCountdown } from "@/components/payments/hold-countdown";
import { StripeCardForm } from "@/components/payments/stripe-card-form";

export function PayActions({
  reservationId,
  holdExpiresAt,
  searchHref,
}: {
  reservationId: string;
  holdExpiresAt: string;
  searchHref: string;
}) {
  const [expired, setExpired] = useState(false);
  return (
    <div className="flex flex-col gap-6">
      <HoldCountdown holdExpiresAt={holdExpiresAt} bookingType="hotel" searchHref={searchHref} onExpire={() => setExpired(true)} />
      {!expired && <StripeCardForm bookingType="hotel" bookingId={reservationId} />}
    </div>
  );
}
