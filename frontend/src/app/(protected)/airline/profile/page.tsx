import type { Metadata } from "next";

import { AirlineProfile } from "./airline-profile";

// FLT-10 (FLT-01, GEN-08): /airline/profile. Airline moderators only: the airline layout's
// RouteGuard and the backend's role and ownership checks. PDF §9 moderator dashboards:
// Dynamic SSR + a client form.
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Airline profile",
};

export default function AirlineProfilePage() {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-4 py-10">
      <h1 className="text-3xl sm:text-4xl">Airline profile</h1>
      <AirlineProfile />
    </main>
  );
}
