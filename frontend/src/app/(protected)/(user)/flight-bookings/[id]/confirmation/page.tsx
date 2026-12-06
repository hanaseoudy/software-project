import type { Metadata } from "next";

import { SessionRecovery } from "@/components/auth";
import { ErrorState } from "@/components/feedback";
import { isApiError, isUnauthorized } from "@/lib/api";
import { serverFetch } from "@/lib/api/server";

import { checkBooking, isMissingBooking } from "./confirmation-data";
import { ConfirmationPoller } from "./confirmation-poller";
import { BookingClosed, BookingConfirmation, BookingNotFound, ConfirmationShell } from "./confirmation-views";

// FLT-6 (FLT-23): /flight-bookings/[id]/confirmation for registered users (the (user) route
// group's RouteGuard). Booking reference, flights, passengers, total paid and the e-ticket
// download. The Stripe card form opens this page after a successful payment.
// Dynamic SSR (PDF §9, user booking pages): private, per-user data that changes when the
// payment webhook arrives, so it is never cached; serverFetch forwards the login cookie and
// uses no-store. GET /api/flight-bookings/:id/confirmation, and on a 409 GET :id/summary
// for the real status (see confirmation-data.ts).
// Errors follow frontend/README.md "Errors in Server Components": no re-throw.
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Flight booking confirmation",
};

export default async function FlightBookingConfirmationPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const result = await checkBooking(serverFetch, id);

  if (result.kind === "error" && isUnauthorized(result.error)) return <SessionRecovery />;

  return (
    <ConfirmationShell>
      {result.kind === "confirmed" && <BookingConfirmation booking={result.booking} />}
      {result.kind === "waiting" && <ConfirmationPoller bookingId={id} />}
      {result.kind === "closed" && <BookingClosed status={result.status} />}
      {result.kind === "error" &&
        (isMissingBooking(result.error) ? (
          <BookingNotFound />
        ) : (
          <ErrorState
            title="We couldn't load your booking"
            message={isApiError(result.error) ? result.error.message : undefined}
            backHref={`/flight-bookings/${encodeURIComponent(id)}/confirmation`}
            backLabel="Try again"
          />
        ))}
    </ConfirmationShell>
  );
}
