import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { ErrorState } from "@/components/feedback";
import { isApiError } from "@/lib/api";
import { serverFetch } from "@/lib/api/server";

import { FlightDetails, type FlightDetailsData } from "./flight-details";

// FLT-2 (FLT-17, GEN-06): /flights/[id]. Guests and users can open it (GET /api/flights/:id is
// public). PDF §9: dynamic SSR, because the seats left change often. The "Book" buttons go to
// /flights/book, which is a registered-user page: a guest is sent to /login by that page's
// layout guard and comes back after logging in (ACC-10). ApiError is caught here and never
// re-thrown (frontend/README.md, "Errors in Server Components").
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Flight details",
};

export default async function FlightDetailsPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;

  let flight: FlightDetailsData;
  try {
    flight = await serverFetch<FlightDetailsData>(`/flights/${encodeURIComponent(id)}`);
  } catch (error) {
    // 400 is an id that is not a valid flight id, which is the same as a flight that is not there.
    if (isApiError(error) && (error.status === 404 || error.status === 400)) notFound();
    return (
      <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-4 py-10">
        <ErrorState title="We couldn't load this flight" error={error} backHref="/flights" backLabel="Back to flights" />
      </main>
    );
  }

  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-4 py-10">
      <FlightDetails flight={flight} flightId={id} />
    </main>
  );
}
