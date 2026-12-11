import { Map } from "lucide-react";
import Link from "next/link";

import { SessionRecovery } from "@/components/auth";
import { EmptyState, ErrorState } from "@/components/feedback";
import { Pagination } from "@/components/pagination";
import { buttonVariants } from "@/components/ui/button";
import { isApiError, isUnauthorized } from "@/lib/api";
import { serverFetch } from "@/lib/api/server";

import { ItineraryCard } from "./itinerary-card";
import { myItinerariesHref, myItinerariesPath, type MyItinerariesPage } from "./my-itineraries-data";

// Main page data loader, inside Suspense for streaming feedback. The existing
// protected/user layouts guard the page; serverFetch forwards the httpOnly cookie.
export async function MyItinerariesList({ page }: { page: number }) {
  let data: MyItinerariesPage;
  try {
    data = await serverFetch<MyItinerariesPage>(myItinerariesPath(page));
  } catch (error) {
    if (isUnauthorized(error)) return <SessionRecovery />;
    return <ErrorState title="We couldn't load your itineraries"
      message={isApiError(error) ? error.message : undefined}
      backHref={myItinerariesHref(page)} backLabel="Try again" />;
  }

  if (data.items.length === 0) {
    if (data.total > 0) {
      return <EmptyState icon={Map} title="There are no itineraries on this page"
        message="Your plans are still here. Return to the first page to find them."
        action={<Link href={myItinerariesHref()} className={buttonVariants()}>Go to the first page</Link>} />;
    }
    return <EmptyState icon={Map} title="Your next adventure starts here"
      message="No itineraries yet. Choose New Itinerary above to start planning your first trip." />;
  }

  const first = (data.page - 1) * data.pageSize + 1;
  const last = first + data.items.length - 1;
  return (
    <section className="flex flex-col gap-5" aria-label="Your itineraries">
      <p className="text-sm">Showing {first}-{last} of {data.total} {data.total === 1 ? "itinerary" : "itineraries"}</p>
      {/* Preserve the backend's updatedAt DESC / id DESC order across all pages. */}
      <ul aria-label="My itineraries" className="grid min-w-0 gap-6 md:grid-cols-2">
        {data.items.map((itinerary) => <li key={itinerary.id} className="min-w-0"><ItineraryCard itinerary={itinerary} /></li>)}
      </ul>
      <Pagination page={data.page} totalPages={data.totalPages} label="My itineraries pages" getPageHref={myItinerariesHref} />
    </section>
  );
}
