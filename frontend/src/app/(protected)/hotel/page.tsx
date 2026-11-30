import type { Metadata } from "next";

import { HotelHome } from "./hotel-home";

// HTL-9 (HTL-08, ACC-04): /hotel, the hotel moderator's home. Hotel moderators only: the hotel
// layout's RouteGuard and the backend's ownership check. PDF §9 moderator dashboards: Dynamic SSR
// + a client component.
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Hotel moderator home",
};

export default function HotelHomePage() {
  return (
    <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-6 px-4 py-10">
      <h1 className="text-3xl sm:text-4xl">Your hotel</h1>
      <HotelHome />
    </main>
  );
}
