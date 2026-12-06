import type { Metadata } from "next";
import { Suspense } from "react";

import { LoadingState } from "@/components/feedback";
import { parsePageParam } from "@/components/pagination";

import { BookingTabs } from "./booking-tabs";
import { PANEL_ID, parseTabParam, tabId } from "./bookings-data";
import { BookingsPanel } from "./bookings-panel";

// FLT-7 (FLT-25, ACC-11, GEN-05): /bookings/flights, registered users only (the (user) route
// group's RouteGuard; the backend returns only the caller's own bookings). Tabs Upcoming,
// Past and Cancelled from GET /api/flight-bookings?group=&page= (10 per page). The tab and
// page live in the URL (?tab=past&page=2); unknown values fall back to Upcoming, page 1.
// Dynamic SSR (PDF §9, user booking pages): private per-user data that changes with every
// booking, so it is rendered on each request and never cached.
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "My flight bookings",
};

type SearchParams = Record<string, string | string[] | undefined>;

export default async function MyFlightBookingsPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const params = await searchParams;
  const group = parseTabParam(params.tab);
  const page = parsePageParam(params.page);

  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-4 py-10">
      <header className="flex flex-col gap-1">
        <h1 className="text-3xl sm:text-4xl">My flight bookings</h1>
        <p>Your confirmed, past and cancelled flights. Open a booking to see all its details.</p>
      </header>
      <BookingTabs active={group} />
      <div role="tabpanel" id={PANEL_ID} aria-labelledby={tabId(group)}>
        {/* A new key per tab and page shows the loading state while the next list loads. */}
        <Suspense
          key={`${group}:${page}`}
          fallback={<LoadingState variant="skeleton" rows={3} label="Loading your flight bookings…" />}
        >
          <BookingsPanel group={group} page={page} />
        </Suspense>
      </div>
    </main>
  );
}
