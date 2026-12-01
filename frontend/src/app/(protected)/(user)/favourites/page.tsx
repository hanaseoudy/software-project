import { Bookmark } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { SessionRecovery } from "@/components/auth";
import { EmptyState, ErrorState } from "@/components/feedback";
import type { FavouritesPage } from "@/components/favourites";
import { parsePageParam } from "@/components/pagination";
import { buttonVariants } from "@/components/ui/button";
import { isApiError, isUnauthorized } from "@/lib/api";
import { serverFetch } from "@/lib/api/server";

import { FavouritesList } from "./favourites-list";

// BON-02 (optional bonus, PDF §12 "favourites"): /favourites, registered users only (the
// (user) layout's RouteGuard; the backend allows the USER role only). My saved hotels and
// public itineraries, newest first, 10 per page (GEN-05), each with "Remove".
// Dynamic SSR + client components: one page is loaded on the server for ?page=.
// Errors follow frontend/README.md "Errors in Server Components": no re-throw.
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Favourites",
};

export default async function FavouritesPageRoute({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const page = parsePageParam((await searchParams).page);

  let result: FavouritesPage;
  try {
    result = await serverFetch<FavouritesPage>(`/favourites?page=${page}`);
  } catch (error) {
    if (isUnauthorized(error)) return <SessionRecovery />;
    return (
      <Shell>
        <ErrorState
          title="We couldn't load your favourites"
          message={isApiError(error) ? error.message : "Something went wrong. Please try again."}
          backHref={`/favourites?page=${page}`}
          backLabel="Try again"
        />
      </Shell>
    );
  }

  if (result.total === 0) {
    return (
      <Shell>
        <EmptyState
          icon={Bookmark}
          title="No favourites yet"
          message="Press Save on a hotel or a public itinerary to keep it here."
          action={
            <div className="flex flex-wrap justify-center gap-3">
              <Link href="/hotels" className={buttonVariants()}>
                Find hotels
              </Link>
              <Link href="/explore" className={buttonVariants({ variant: "neutral" })}>
                Explore itineraries
              </Link>
            </div>
          }
        />
      </Shell>
    );
  }

  if (result.items.length === 0) {
    // ?page= is past the last page
    return (
      <Shell>
        <EmptyState
          title="This page is empty"
          message={`You have ${result.totalPages} ${result.totalPages === 1 ? "page" : "pages"} of favourites.`}
          action={
            <Link href="/favourites" className={buttonVariants()}>
              Go to the first page
            </Link>
          }
        />
      </Shell>
    );
  }

  return (
    <Shell>
      {/* key: a new page, or a removal that changed the total, starts from the fresh data */}
      <FavouritesList key={`${result.page}-${result.total}`} initial={result} />
    </Shell>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-4 py-10">
      <div className="flex flex-col gap-1">
        <h1 className="text-3xl sm:text-4xl">Favourites</h1>
        <p className="text-sm">Your saved hotels and public itineraries.</p>
      </div>
      {children}
    </main>
  );
}
