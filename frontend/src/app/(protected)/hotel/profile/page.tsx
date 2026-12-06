import type { Metadata } from "next";

import { HotelProfile } from "./hotel-profile";

// HTL-10 (HTL-01, GEN-08): /hotel/profile. Hotel moderators only: the hotel layout's RouteGuard
// and the backend's ownership check. PDF §9 moderator dashboards: Dynamic SSR + a client form.
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Hotel profile",
};

export default function HotelProfilePage() {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-4 py-10">
      <h1 className="text-3xl sm:text-4xl">Hotel profile</h1>
      <HotelProfile />
    </main>
  );
}
