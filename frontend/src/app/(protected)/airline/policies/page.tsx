import type { Metadata } from "next";

import { AirlinePolicies } from "./airline-policies";

// FLT-11 (FLT-08, FLT-09): /airline/policies. Airline moderators only: the airline layout's
// RouteGuard and the backend's role and ownership checks. PDF §9 moderator dashboards:
// dynamic SSR + a client form.
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Airline policies",
};

export default function AirlinePoliciesPage() {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-4 py-10">
      <h1 className="text-3xl sm:text-4xl">Airline policies</h1>
      <AirlinePolicies />
    </main>
  );
}
