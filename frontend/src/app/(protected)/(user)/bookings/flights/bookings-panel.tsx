// FLT-7: the content of the selected tab, loaded on the server with serverFetch (login
// cookie, no-store). Errors follow frontend/README.md "Errors in Server Components": no
// re-throw; 401 renders FND-2's session recovery.

import { Plane } from "lucide-react";
import Link from "next/link";

import { SessionRecovery } from "@/components/auth";
import { EmptyState, ErrorState } from "@/components/feedback";
import { Pagination } from "@/components/pagination";
import { buttonVariants } from "@/components/ui/button";
import { isApiError, isUnauthorized } from "@/lib/api";
import { serverFetch } from "@/lib/api/server";

import { BookingCard } from "./booking-card";
import { listHref, listPath, TABS, totalPagesOf, type BookingGroup, type FlightBookingsPage } from "./bookings-data";

const SEARCH_HREF = "/flights";

export async function BookingsPanel({ group, page }: { group: BookingGroup; page: number }) {
  const tab = TABS.find((t) => t.group === group) ?? TABS[0];

  let data: FlightBookingsPage;
  try {
    data = await serverFetch<FlightBookingsPage>(listPath(group, page));
  } catch (error) {
    if (isUnauthorized(error)) return <SessionRecovery />;
    return (
      <ErrorState
        title="We couldn't load your flight bookings"
        message={isApiError(error) ? error.message : undefined}
        backHref={listHref(group, page)}
        backLabel="Try again"
      />
    );
  }

  const totalPages = totalPagesOf(data);

  if (data.items.length === 0) {
    // A page past the end (for example ?page=9) of a tab that has bookings.
    if (data.total > 0) {
      return (
        <EmptyState
          icon={Plane}
          title="There are no bookings on this page"
          message={`This tab has ${totalPages} ${totalPages === 1 ? "page" : "pages"} of bookings.`}
          action={
            <Link href={listHref(group)} className={buttonVariants()}>
              Go to the first page
            </Link>
          }
        />
      );
    }
    return (
      <EmptyState
        icon={Plane}
        title={tab.emptyTitle}
        message={tab.emptyMessage}
        action={
          <Link href={SEARCH_HREF} className={buttonVariants()}>
            Search flights
          </Link>
        }
      />
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm">
        {data.total} {data.total === 1 ? "booking" : "bookings"}
      </p>
      <ul className="flex flex-col gap-4" aria-label={`${tab.label} flight bookings`}>
        {data.items.map((booking) => (
          <li key={booking.id}>
            <BookingCard booking={booking} />
          </li>
        ))}
      </ul>
      <Pagination
        page={data.page}
        totalPages={totalPages}
        label={`${tab.label} flight booking pages`}
        getPageHref={(p) => listHref(group, p)}
      />
    </div>
  );
}
