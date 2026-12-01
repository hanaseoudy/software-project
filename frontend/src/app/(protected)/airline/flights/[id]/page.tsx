import type { Metadata } from "next";

import { EditFlight } from "./edit-flight";

// FLT-13 (FLT-05, FLT-06, FLT-30): /airline/flights/[id]. Airline moderators only: the
// airline layout's RouteGuard and the backend's role and ownership checks. PDF §9 moderator
// dashboards: dynamic SSR + a client form.
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Edit flight",
};

export default async function EditFlightPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-4 py-10">
      <EditFlight flightId={id} />
    </main>
  );
}
