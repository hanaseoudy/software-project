"use client";

// HTL-4: the live part of the hotel checkout summary: the hold countdown (PAYC-2,
// HTL-18) and the hotel's policies with the required acceptance checkbox (PAYC-3,
// PAY-02). When the hold runs out, the countdown shows the expiry message with a way
// back to hotel search, and the policies and "Continue to payment" are hidden.

import Link from "next/link";
import { useState } from "react";

import { HoldCountdown } from "@/components/payments/hold-countdown";
import { PolicyAcceptance } from "@/components/payments/policy-acceptance";

export function SummaryActions({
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
      {!expired && (
        <>
          <PolicyAcceptance bookingType="hotel" bookingId={reservationId} />
          {/* GEN-14: a way back that does not pretend the hold is cancelled */}
          <p className="text-sm">
            Leaving this page does not cancel the hold: your rooms stay held until the timer ends.{" "}
            <Link href={searchHref} className="font-heading underline underline-offset-2">
              Back to hotel search
            </Link>
          </p>
        </>
      )}
    </div>
  );
}
