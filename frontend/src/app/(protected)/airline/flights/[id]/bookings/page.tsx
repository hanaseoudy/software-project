import type { Metadata } from "next";

import { FlightBookings } from "./flight-bookings";

// FLT-14 (FLT-29, ACC-11): /airline/flights/[id]/bookings. Airline moderators only: the airline
// layout's RouteGuard and the backend's role and ownership checks (403 for another airline's
// flight). PDF §9 moderator dashboards: dynamic SSR + a client component for the CSV export.
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Flight bookings",
};

export default async function FlightBookingsPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-6 px-4 py-10">
      <FlightBookings flightId={id} />
    </main>
  );
}
