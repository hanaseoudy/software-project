import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { SessionRecovery } from "@/components/auth";
import { ErrorState } from "@/components/feedback";
import { isApiError, isUnauthorized } from "@/lib/api";
import { serverFetch } from "@/lib/api/server";

import { ItineraryOverview } from "./itinerary-overview";
import { itineraryPath, readOverview, validItineraryId } from "./overview-data";
import type { BookingLinksPage } from "./booking-links-data";

// ITN-3 / PDF section 9: owner-only changing data uses dynamic SSR. Interactive
// mutations use the existing client API; protected/user layouts supply the guards.
export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "My itinerary" };

export default async function ItineraryOverviewPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!validItineraryId(id)) notFound();
  let data;
  let bookings: BookingLinksPage | undefined;
  let bookingsError: string | undefined;
  try {
    data = await readOverview(serverFetch, id);
  } catch (error) {
    if (isUnauthorized(error)) return <SessionRecovery />;
    if (isApiError(error) && [400, 403, 404].includes(error.status)) notFound();
    return <main className="mx-auto w-full max-w-5xl px-4 py-10">
      <ErrorState title="We couldn't load this itinerary"
        message={isApiError(error) ? error.message : undefined}
        backHref={itineraryPath(id)} backLabel="Try again" />
    </main>;
  }
  // Outside the try above: notFound() works by throwing, so inside it the outer catch would swallow it.
  try { bookings = await serverFetch<BookingLinksPage>(`${itineraryPath(id)}/bookings`); }
  catch (error) {
    // The session can expire between the two requests: offer to sign in again, as for the itinerary itself.
    if (isUnauthorized(error)) return <SessionRecovery />;
    if (isApiError(error) && [400, 403, 404].includes(error.status)) notFound();
    bookingsError = isApiError(error) ? error.message : "We couldn't load linked bookings.";
  }
  return <ItineraryOverview key={id} initial={data} initialBookings={bookings} initialBookingsError={bookingsError} />;
}
