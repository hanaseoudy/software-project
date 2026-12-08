import type { Metadata } from "next";
import Link from "next/link";

import { SessionRecovery } from "@/components/auth";
import { ErrorState } from "@/components/feedback";
import { buttonVariants } from "@/components/ui/button";
import { isApiError, isUnauthorized } from "@/lib/api";
import { serverFetch } from "@/lib/api/server";

import { isUnavailable } from "../../../hotel-bookings/[id]/confirmation/reservation-data";
import { Notice } from "../../../hotel-bookings/[id]/confirmation/reservation-views";
import { LIST_HREF, reservationPath, type ReservationDetails } from "./reservation-details-data";
import { ReservationDetailsView } from "./reservation-details";

// HTL-8 (HTL-20, HTL-21, HTL-23, PAY-03, ACC-11): /bookings/hotels/[id] for registered users (the
// (user) route group's RouteGuard). Full details of one of the user's hotel reservations,
// "Cancel reservation" (whole reservation, before check-in) with the refund from the hotel's
// tiers and a confirm dialog (GEN-03), the refund status after a cancellation, and the rating
// and review once the stay is Completed.
// Dynamic SSR (PDF §9, user booking pages): private data that changes on cancel and on the
// refund webhook, so it is never cached; serverFetch forwards the login cookie and uses no-store.
// Another guest's reservation is 404 (ACC-11). Errors follow frontend/README.md "Errors in Server
// Components": no re-throw.
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Hotel reservation details",
};

export default async function HotelReservationDetailsPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;

  let reservation: ReservationDetails | null = null;
  let error: unknown = null;
  try {
    reservation = await serverFetch<ReservationDetails>(reservationPath(id));
  } catch (caught) {
    error = caught;
  }

  if (error !== null && isUnauthorized(error)) return <SessionRecovery />;

  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-4 py-10">
      <h1 className="text-3xl sm:text-4xl">Hotel reservation details</h1>
      {reservation && <ReservationDetailsView reservation={reservation} />}
      {error !== null &&
        (isUnavailable(error) ? (
          <>
            <Notice title="We couldn't find this reservation">
              <p>Check the link, or open the reservation from your list of hotel reservations.</p>
            </Notice>
            <Link href={LIST_HREF} className={buttonVariants({ className: "self-start" })}>
              My hotel reservations
            </Link>
          </>
        ) : (
          <ErrorState
            title="We couldn't load your reservation"
            message={isApiError(error) ? error.message : undefined}
            backHref={`/bookings/hotels/${encodeURIComponent(id)}`}
            backLabel="Try again"
          />
        ))}
    </main>
  );
}
