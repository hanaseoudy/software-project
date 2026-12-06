import type { Metadata } from "next";

import { SessionRecovery } from "@/components/auth";
import { ErrorState } from "@/components/feedback";
import { isApiError, isUnauthorized } from "@/lib/api";
import { serverFetch } from "@/lib/api/server";

import { isMissingBooking } from "../../../flight-bookings/[id]/confirmation/confirmation-data";
import { BookingNotFound } from "../../../flight-bookings/[id]/confirmation/confirmation-views";
import { detailsPath, type FlightBookingDetails } from "./booking-details-data";
import { FlightBookingDetailsView } from "./booking-details";

// FLT-8 (FLT-25, FLT-26, PAY-03, ACC-11): /bookings/flights/[id] for registered users (the
// (user) route group's RouteGuard). Full details of one of the user's flight bookings, the
// e-ticket download, "Cancel booking" with the refund from the airline's tiers (GEN-03 confirm)
// and the refund status after a cancellation.
// Dynamic SSR (PDF §9, user booking pages): private data that changes on cancel and on the
// refund webhook, so it is never cached; serverFetch forwards the login cookie and uses no-store.
// Another user's booking is 404 (ACC-11). Errors follow frontend/README.md "Errors in Server
// Components": no re-throw.
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Flight booking details",
};

export default async function FlightBookingDetailsPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;

  let booking: FlightBookingDetails | null = null;
  let error: unknown = null;
  try {
    booking = await serverFetch<FlightBookingDetails>(detailsPath(id));
  } catch (caught) {
    error = caught;
  }

  if (error !== null && isUnauthorized(error)) return <SessionRecovery />;

  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-4 py-10">
      <h1 className="text-3xl sm:text-4xl">Flight booking details</h1>
      {booking && <FlightBookingDetailsView booking={booking} />}
      {error !== null &&
        (isMissingBooking(error) ? (
          <BookingNotFound />
        ) : (
          <ErrorState
            title="We couldn't load your booking"
            message={isApiError(error) ? error.message : undefined}
            backHref={`/bookings/flights/${encodeURIComponent(id)}`}
            backLabel="Try again"
          />
        ))}
    </main>
  );
}
