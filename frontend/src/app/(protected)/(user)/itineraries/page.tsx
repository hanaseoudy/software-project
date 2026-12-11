import type { Metadata } from "next";
import Link from "next/link";
import { Plus } from "lucide-react";
import { Suspense } from "react";

import { LoadingState } from "@/components/feedback";
import { parsePageParam } from "@/components/pagination";
import { buttonVariants } from "@/components/ui/button";

import { NEW_ITINERARY_HREF } from "./my-itineraries-data";
import { MyItinerariesList } from "./my-itineraries-list";

// ITN-03 / PDF section 9: private, changing user data requires dynamic SSR.
// Shared protected/user layouts retain authentication and role enforcement.
export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "My Itineraries" };

type SearchParams = Record<string, string | string[] | undefined>;
export default async function MyItinerariesPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const page = parsePageParam((await searchParams).page);
  return (
    <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-8 px-4 py-10 sm:px-6">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          <p className="mb-2 text-sm font-heading uppercase tracking-widest">Your travel plans</p>
          <h1 className="font-display text-3xl sm:text-4xl">My Itineraries</h1>
          <p className="mt-3 max-w-xl">Every trip, in one place. Your most recently updated plans appear first.</p>
        </div>
        <Link href={NEW_ITINERARY_HREF} className={buttonVariants({ className: "shrink-0 self-start sm:self-auto" })}>
          <Plus aria-hidden="true" />New Itinerary
        </Link>
      </header>
      <Suspense key={page} fallback={<LoadingState variant="skeleton" rows={3} label="Loading your itineraries..." />}>
        <MyItinerariesList page={page} />
      </Suspense>
    </main>
  );
}
