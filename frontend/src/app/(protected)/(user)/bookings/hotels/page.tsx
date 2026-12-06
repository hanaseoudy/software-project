import type { Metadata } from "next";
import { Suspense } from "react";

import { LoadingState } from "@/components/feedback";
import { parsePageParam } from "@/components/pagination";

import { ReservationTabs } from "./reservation-tabs";
import { parseTabParam } from "./reservations-data";
import { ReservationsPanel, ReservationsView } from "./reservations-view";

// HTL-7 (HTL-20, ACC-11, GEN-05): /bookings/hotels, registered users only (the (user) route
// group's RouteGuard; the backend returns only the caller's own reservations). Tabs Upcoming,
// Past and Cancelled from GET /api/hotel-bookings?group=&page= (10 per page). The tab and page
// live in the URL (?tab=past&page=2); unknown values fall back to Upcoming, page 1.
// Dynamic SSR (PDF §9, user booking pages): private per-user data that changes with every
// reservation, so it is rendered on each request and never cached.
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "My hotel reservations",
};

type SearchParams = Record<string, string | string[] | undefined>;

export default async function MyHotelReservationsPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const params = await searchParams;
  const group = parseTabParam(params.tab);
  const page = parsePageParam(params.page);

  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-4 py-10">
      <header className="flex flex-col gap-1">
        <h1 className="text-3xl sm:text-4xl">My hotel reservations</h1>
        <p>Your upcoming, past and cancelled hotel stays. Open a reservation to see all its details.</p>
      </header>
      {/* A new key per tab and page shows the loading state while the next list loads. */}
      <Suspense
        key={`${group}:${page}`}
        fallback={
          <>
            <ReservationTabs active={group} />
            <ReservationsPanel group={group}>
              <LoadingState variant="skeleton" rows={3} label="Loading your hotel reservations…" />
            </ReservationsPanel>
          </>
        }
      >
        <ReservationsView group={group} page={page} />
      </Suspense>
    </main>
  );
}
