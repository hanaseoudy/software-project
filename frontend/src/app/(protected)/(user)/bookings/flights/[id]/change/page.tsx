import type { Metadata } from "next";

import { ChangeFlight } from "./change-flight";

// FLT-16 (FLT-27, optional): /bookings/flights/[id]/change. Registered users only: the (user)
// layout's RouteGuard and the backend's checks (your own CONFIRMED booking). PDF §9 user booking
// pages: dynamic SSR + a client form.
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Change your flight",
};

export default async function ChangeFlightPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-4 py-10">
      <ChangeFlight bookingId={id} />
    </main>
  );
}
