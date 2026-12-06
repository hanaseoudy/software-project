import { CalendarX } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { SessionRecovery } from "@/components/auth";
import { EmptyState, ErrorState } from "@/components/feedback";
import { Pagination, parsePageParam } from "@/components/pagination";
import { BookingStatusBadge } from "@/components/shared/booking-status-badge";
import { buttonVariants } from "@/components/ui/button";
import { isApiError, isUnauthorized } from "@/lib/api";
import { serverFetch } from "@/lib/api/server";
import type { CurrentUser } from "@/lib/auth/types";
import { formatMoney } from "@/lib/format";
import { cn } from "@/lib/utils";

import {
  formatStayDay,
  parseStatusParam,
  reservationsHref,
  reservationsPath,
  STATUS_FILTERS,
  type HotelReservationsPage,
} from "./reservation-types";

// HTL-14 (HTL-22): /hotel/reservations, hotel moderators only (the hotel layout's RouteGuard;
// the backend checks that the moderator is assigned to the hotel). PDF §9 moderator dashboards:
// Dynamic SSR. Hotel id: /auth/me providerId (BE-2). Reservations:
// GET /api/hotels/:id/reservations?page=&status= (latest check-in first, 10 per page, GEN-05).
// ApiError is never re-thrown (frontend/README.md).
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Reservations",
};

type SearchParams = Record<string, string | string[] | undefined>;

export default async function HotelReservationsPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const params = await searchParams;
  const page = parsePageParam(params.page);
  const status = parseStatusParam(params.status);

  let hotelId: string | null;
  let data: HotelReservationsPage | null = null;
  try {
    const me = await serverFetch<CurrentUser>("/auth/me");
    hotelId = me.providerType === "hotel" ? (me.providerId ?? null) : null;
    if (hotelId) data = await serverFetch<HotelReservationsPage>(reservationsPath(hotelId, status, page));
  } catch (error) {
    if (isUnauthorized(error)) return <SessionRecovery />;
    return (
      <Shell status={status}>
        <ErrorState
          title="We couldn't load your reservations"
          message={isApiError(error) ? error.message : "Something went wrong. Please try again."}
          backHref={reservationsHref(status, page)}
          backLabel="Try again"
        />
      </Shell>
    );
  }

  if (!hotelId || !data) {
    return (
      <Shell status={status}>
        <ErrorState
          title="No hotel is linked to your account"
          message="Ask an admin to link your moderator account to a hotel, then try again."
          backHref="/hotel"
        />
      </Shell>
    );
  }

  return (
    <Shell status={status}>
      {data.items.length === 0 ? (
        <EmptyState
          icon={CalendarX}
          title={status ? "No reservations with this status" : "No reservations yet"}
          message={
            data.total > 0
              ? "There are no reservations on this page."
              : status
                ? "Try another status, or show all reservations."
                : "Reservations will appear here after guests book and pay."
          }
          action={
            status ? (
              <Link href="/hotel/reservations" className={cn(buttonVariants({ variant: "secondary" }))}>
                Show all reservations
              </Link>
            ) : undefined
          }
        />
      ) : (
        <>
          <p aria-live="polite">{data.total === 1 ? "1 reservation" : `${data.total} reservations`}</p>
          <ul className="flex flex-col gap-4" aria-label="Reservations">
            {data.items.map((reservation) => (
              <li
                key={reservation.id}
                className="flex flex-col gap-3 rounded-base border-2 border-border bg-secondary-background p-4 shadow-shadow"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="font-heading text-base">{reservation.guest.name ?? "Guest"}</h2>
                  <BookingStatusBadge status={reservation.status} />
                </div>
                <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
                  <Detail label="Check-in" value={formatStayDay(reservation.checkIn)} />
                  <Detail label="Check-out" value={formatStayDay(reservation.checkOut)} />
                  <Detail label="Email" value={reservation.guest.email ?? "—"} />
                  <Detail
                    label="Rooms"
                    value={reservation.roomCount === 1 ? "1 room" : `${reservation.roomCount} rooms`}
                  />
                  <Detail label="Reference" value={reservation.bookingReference ?? "—"} />
                  <Detail label="Total" value={formatMoney(reservation.totalPrice)} />
                </dl>
              </li>
            ))}
          </ul>
        </>
      )}

      <Pagination
        page={data.page}
        totalPages={data.totalPages}
        label="Reservation pages"
        getPageHref={(p) => reservationsHref(status, p)}
      />
    </Shell>
  );
}

function Detail({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-col">
      <dt className="font-heading">{label}</dt>
      <dd className="break-words">{value}</dd>
    </div>
  );
}

function Shell({ status, children }: { status: ReturnType<typeof parseStatusParam>; children: React.ReactNode }) {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-4 py-10">
      <header className="flex flex-col gap-1">
        <h1 className="text-3xl sm:text-4xl">Reservations</h1>
        <p>See who is booked at your hotel, for which dates, and the status of each reservation.</p>
      </header>
      <nav aria-label="Filter by status" className="flex flex-wrap gap-2">
        <Link
          href="/hotel/reservations"
          aria-current={status === null ? "page" : undefined}
          className={cn(buttonVariants({ variant: status === null ? "default" : "secondary", size: "sm" }))}
        >
          All
        </Link>
        {STATUS_FILTERS.map((filter) => (
          <Link
            key={filter.value}
            href={reservationsHref(filter.value, 1)}
            aria-current={status === filter.value ? "page" : undefined}
            className={cn(buttonVariants({ variant: status === filter.value ? "default" : "secondary", size: "sm" }))}
          >
            {filter.label}
          </Link>
        ))}
      </nav>
      {children}
    </main>
  );
}
