import type { Metadata } from "next";

import { SessionRecovery } from "@/components/auth";
import { ErrorState } from "@/components/feedback";
import { isApiError, isUnauthorized } from "@/lib/api";
import { serverFetch } from "@/lib/api/server";

import { ConfirmationPoller } from "./confirmation-poller";
import { checkReservation, isUnavailable } from "./reservation-data";
import { ConfirmationShell, ReservationCancelled, ReservationConfirmation, ReservationUnavailable } from "./reservation-views";

// HTL-6 (HTL-17): /hotel-bookings/[id]/confirmation for registered users (the (user) route
// group's RouteGuard). Booking reference, hotel, rooms, dates, nights, guests and the total
// paid. The Stripe card form opens this page after a successful payment (/checkout/hotel/[id]/pay).
// Dynamic SSR (PDF §9, user booking pages): private, per-user data that changes when the
// payment webhook arrives, so it is never cached; serverFetch forwards the login cookie and
// uses no-store. GET /api/hotel-bookings/:id (see reservation-data.ts).
// Errors follow frontend/README.md "Errors in Server Components": no re-throw.
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Hotel reservation confirmation",
};

export default async function HotelReservationConfirmationPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const result = await checkReservation(serverFetch, id);

  if (result.kind === "error" && isUnauthorized(result.error)) return <SessionRecovery />;

  return (
    <ConfirmationShell>
      {result.kind === "confirmed" && <ReservationConfirmation reservation={result.reservation} />}
      {result.kind === "waiting" && <ConfirmationPoller reservationId={id} />}
      {result.kind === "cancelled" && <ReservationCancelled reservation={result.reservation} />}
      {result.kind === "error" &&
        (isUnavailable(result.error) ? (
          <ReservationUnavailable />
        ) : (
          <ErrorState
            title="We couldn't load your reservation"
            message={isApiError(result.error) ? result.error.message : undefined}
            backHref={`/hotel-bookings/${encodeURIComponent(id)}/confirmation`}
            backLabel="Try again"
          />
        ))}
    </ConfirmationShell>
  );
}
