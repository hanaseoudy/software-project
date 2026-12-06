import { CalendarX } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { SessionRecovery } from "@/components/auth";
import { EmptyState, ErrorState } from "@/components/feedback";
import { Pagination, parsePageParam } from "@/components/pagination";
import { BookingStatusBadge } from "@/components/shared/booking-status-badge";
import { buttonVariants } from "@/components/ui/button";
import { isApiError, isUnauthorized, type FieldErrors } from "@/lib/api";
import { serverFetch } from "@/lib/api/server";
import { formatMoney } from "@/lib/format";

import { BookingFilters } from "./booking-filters";
import {
  BOOKINGS_PATH,
  bookingsApiPath,
  bookingsHref,
  formatDay,
  formatTravelDates,
  hasFilters,
  parseFilters,
  type AdminBookingsPage,
} from "./booking-types";

// ACC-10 (ACC-17): /admin/system/bookings, admins only (the admin/system layout's RouteGuard; the
// backend checks the role too). PDF §9 admin dashboards: Dynamic SSR. A read-only list from
// GET /api/admin/bookings?type=&status=&from=&to=&page= (newest first, 10 per page, GEN-05).
// ApiError is never re-thrown (frontend/README.md).
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "All bookings",
};

type SearchParams = Record<string, string | string[] | undefined>;

export default async function AdminBookingsPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const params = await searchParams;
  const filters = parseFilters(params);
  const page = parsePageParam(params.page);
  // A new filter in the URL starts the form from it (also after "Clear filters").
  const filtersKey = bookingsHref(filters, 1);

  let data: AdminBookingsPage;
  try {
    data = await serverFetch<AdminBookingsPage>(bookingsApiPath(filters, page));
  } catch (error) {
    if (isUnauthorized(error)) return <SessionRecovery />;
    if (isApiError(error) && error.status === 400) {
      // invalid filters in the URL, e.g. "From must not be after to": show them with the message
      const fieldErrors: FieldErrors = Object.keys(error.fieldErrors).length ? error.fieldErrors : { to: [error.message] };
      return (
        <Shell>
          <BookingFilters key={filtersKey} initial={filters} errors={fieldErrors} />
        </Shell>
      );
    }
    return (
      <Shell>
        <BookingFilters key={filtersKey} initial={filters} />
        <ErrorState
          title="We couldn't load the bookings"
          message={isApiError(error) ? error.message : "Something went wrong. Please try again."}
          backHref={bookingsHref(filters, page)}
          backLabel="Try again"
        />
      </Shell>
    );
  }

  const filtered = hasFilters(filters);

  return (
    <Shell>
      <BookingFilters key={filtersKey} initial={filters} />

      {data.items.length === 0 ? (
        <EmptyState
          icon={CalendarX}
          title={filtered ? "No bookings match these filters" : "No bookings yet"}
          message={
            data.total > 0
              ? "There are no bookings on this page."
              : filtered
                ? "Try another type, status or date range."
                : "Flight and hotel bookings will appear here when users book."
          }
          action={
            filtered ? (
              <Link href={BOOKINGS_PATH} className={buttonVariants({ variant: "secondary" })}>
                Show all bookings
              </Link>
            ) : undefined
          }
        />
      ) : (
        <>
          <p aria-live="polite">{data.total === 1 ? "1 booking" : `${data.total} bookings`}</p>
          <ul className="flex flex-col gap-4" aria-label="Bookings">
            {data.items.map((booking) => (
              <li
                key={`${booking.type}-${booking.id}`}
                className="flex flex-col gap-3 rounded-base border-2 border-border bg-secondary-background p-4 shadow-shadow"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="font-heading text-base [overflow-wrap:anywhere]">
                    {booking.type === "hotel" ? "Hotel" : "Flight"} · {booking.reference ?? "No reference yet"}
                  </h2>
                  <BookingStatusBadge status={booking.status} />
                </div>
                <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2 lg:grid-cols-3">
                  <Detail
                    label="User"
                    value={booking.user ? `${booking.user.name || "—"} (${booking.user.email})` : "Deleted account"}
                  />
                  <Detail label={booking.type === "hotel" ? "Hotel" : "Airline"} value={booking.provider ?? "—"} />
                  <Detail
                    label={booking.type === "hotel" ? "Stay" : "Travel dates"}
                    value={formatTravelDates(booking.startDate, booking.endDate)}
                  />
                  <Detail label="Amount" value={formatMoney(booking.amount, booking.currency)} />
                  <Detail label="Booked on" value={formatDay(booking.createdAt)} />
                </dl>
              </li>
            ))}
          </ul>
        </>
      )}

      <Pagination
        page={data.page}
        totalPages={data.totalPages}
        label="Booking pages"
        getPageHref={(p) => bookingsHref(filters, p)}
      />
    </Shell>
  );
}

function Detail({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-col">
      <dt className="font-heading">{label}</dt>
      <dd className="[overflow-wrap:anywhere]">{value}</dd>
    </div>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-6 px-4 py-10">
      <header className="flex flex-col gap-2">
        <Link href="/admin/system" className="w-fit text-sm font-heading underline underline-offset-2">
          ← Admin home
        </Link>
        <h1 className="text-3xl sm:text-4xl">All bookings</h1>
        <p>Every flight and hotel booking on the platform, newest first. This list is read-only.</p>
      </header>
      {children}
    </main>
  );
}
