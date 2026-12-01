import type { Metadata } from "next";

import { CreateFlightForm } from "./create-flight-form";

// FLT-12 (FLT-03, FLT-04, FLT-02, GEN-06): /airline/flights/new. Airline moderators only:
// the airline layout's RouteGuard and the backend's role and ownership checks on every
// call. PDF §9 moderator dashboards: Dynamic SSR + a client form.
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Create a flight",
};

export default function CreateFlightPage() {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-4 py-10">
      <h1 className="text-3xl sm:text-4xl">Create a flight</h1>
      <CreateFlightForm />
    </main>
  );
}
