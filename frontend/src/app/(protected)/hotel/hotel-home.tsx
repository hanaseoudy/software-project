"use client";

// HTL-9 (HTL-08): the moderator's home. Shows each room's status for a chosen date range:
// Available, Booked (with the reservation reference) or Blocked.
//   GET /api/hotels/:hotelId/availability?startDate=&endDate=&page=   (10 rooms per page, GEN-05)
// The hotel is the moderator's own (providerId from /auth/me); the backend checks that too (GEN-13).
// Days that are in none of a bookable range, a block or a reservation have no period; the page
// says so instead of inventing a status.

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";

import { useCurrentUser } from "@/components/auth";
import { EmptyState, ErrorState, LoadingState, Spinner } from "@/components/feedback";
import { FormField } from "@/components/forms";
import { Pagination } from "@/components/pagination";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { apiFetch, isApiError, type FieldErrors, type Paginated } from "@/lib/api";

export interface RoomPeriod {
  status: "AVAILABLE" | "BOOKED" | "BLOCKED";
  startDate: string;
  endDate: string;
  reservationReference?: string;
  reservationStatus?: string;
}

export interface RoomStatus {
  roomId: string;
  roomNumber: string;
  type: string;
  isActive: boolean;
  periods: RoomPeriod[];
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const STATUS_LABELS: Record<RoomPeriod["status"], string> = {
  AVAILABLE: "Available",
  BOOKED: "Booked",
  BLOCKED: "Blocked",
};

const LINKS = [
  { href: "/hotel/profile", label: "Hotel profile" },
  { href: "/hotel/policies", label: "Policies" },
  { href: "/hotel/rooms/new", label: "Add a room" },
  { href: "/hotel/reservations", label: "Reservations" },
  { href: "/hotel/reviews", label: "Reviews" },
];

/** A day as YYYY-MM-DD in the moderator's own time zone (not UTC, which can be another date). */
function isoDay(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

/** The first range shown: today and the next 13 days. */
export function defaultRange(now: Date = new Date()): { startDate: string; endDate: string } {
  const end = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 13);
  return { startDate: isoDay(now), endDate: isoDay(end) };
}

/** Client checks that mirror RoomStatusQueryDto (UX only, GEN-13). */
export function validateRange(startDate: string, endDate: string): FieldErrors {
  const errors: FieldErrors = {};
  if (!DAY.test(startDate)) errors.startDate = ["Choose the first day."];
  if (!DAY.test(endDate)) errors.endDate = ["Choose the last day."];
  if (Object.keys(errors).length === 0 && endDate < startDate) {
    errors.endDate = ["The last day cannot be before the first day."];
  }
  return errors;
}

export function HotelHome() {
  const { user, status } = useCurrentUser();
  if (status === "loading") return <LoadingState label="Loading your hotel" />;
  const hotelId = user?.providerType === "hotel" ? user.providerId : null;
  return (
    <>
      <nav aria-label="Hotel pages" className="flex flex-wrap gap-3">
        {LINKS.map((link) => (
          <Link key={link.href} href={link.href} className={buttonVariants({ variant: "secondary" })}>
            {link.label}
          </Link>
        ))}
      </nav>
      {hotelId ? (
        <Rooms hotelId={hotelId} />
      ) : (
        <ErrorState
          title="No hotel is linked to your account"
          message="Ask an admin to link your moderator account to a hotel, then try again."
        />
      )}
    </>
  );
}

function Rooms({ hotelId }: { hotelId: string }) {
  const initial = defaultRange();
  const [startDate, setStartDate] = useState(initial.startDate);
  const [endDate, setEndDate] = useState(initial.endDate);
  const [applied, setApplied] = useState(initial);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [page, setPage] = useState(1);
  const [data, setData] = useState<Paginated<RoomStatus> | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [loading, setLoading] = useState(true);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    const query = new URLSearchParams({ startDate: applied.startDate, endDate: applied.endDate, page: String(page) });
    apiFetch<Paginated<RoomStatus>>(`/hotels/${encodeURIComponent(hotelId)}/availability?${query}`)
      .then((result) => {
        if (cancelled) return;
        setData(result);
        setError(null);
      })
      .catch((cause) => {
        if (cancelled) return;
        if (isApiError(cause) && Object.keys(cause.fieldErrors).length > 0) setErrors(cause.fieldErrors);
        else setError(cause ?? new Error("failed"));
      })
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [hotelId, applied, page, attempt]);

  const retry = useCallback(() => {
    setError(null);
    setLoading(true);
    setAttempt((n) => n + 1);
  }, []);

  function show(event: React.FormEvent) {
    event.preventDefault();
    const found = validateRange(startDate, endDate);
    setErrors(found);
    if (Object.keys(found).length > 0) return;
    setLoading(true);
    setPage(1);
    setApplied({ startDate, endDate });
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="font-display text-xl">Room status</CardTitle>
        <CardDescription>Choose the days to look at. Both days are included.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-6">
        <form noValidate onSubmit={show} className="flex flex-col gap-3 sm:flex-row sm:items-end">
          <FormField name="startDate" label="From" errors={errors}>
            {(props) => <Input {...props} type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} />}
          </FormField>
          <FormField name="endDate" label="To" errors={errors}>
            {(props) => <Input {...props} type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} />}
          </FormField>
          <Button type="submit" disabled={loading}>
            {loading && <Spinner />}
            Show rooms
          </Button>
        </form>

        {error ? (
          <ErrorState error={error} onRetry={retry} />
        ) : !data ? (
          loading && <LoadingState label="Loading rooms" />
        ) : data.items.length === 0 ? (
          <EmptyState
            title="No rooms yet"
            message="Add your first room to see its status here."
            action={<Link href="/hotel/rooms/new" className={buttonVariants()}>Add a room</Link>}
          />
        ) : (
          <div className="flex flex-col gap-4" aria-busy={loading}>
            <ul className="flex flex-col gap-3" aria-label="Rooms">
              {data.items.map((room) => (
                <RoomRow key={room.roomId} room={room} />
              ))}
            </ul>
            <Pagination
              page={data.page}
              totalPages={data.totalPages}
              onPageChange={(next) => {
                setLoading(true);
                setPage(next);
              }}
              disabled={loading}
              label="Rooms pages"
            />
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function RoomRow({ room }: { room: RoomStatus }) {
  return (
    <li className="flex flex-col gap-2 rounded-base border-2 border-border bg-secondary-background p-4">
      <p className="font-heading">
        Room {room.roomNumber}, {room.type}
        {!room.isActive && " (deactivated)"}
      </p>
      {room.periods.length === 0 ? (
        <p className="text-sm">Not open for booking on these days.</p>
      ) : (
        <ul className="flex flex-col gap-1 text-sm">
          {room.periods.map((period) => (
            <li key={`${period.status}-${period.startDate}-${period.endDate}`}>
              <span className="font-heading">{STATUS_LABELS[period.status]}</span>: {period.startDate} to{" "}
              {period.endDate}
              {period.status === "BOOKED" && period.reservationReference && (
                <> (reservation {period.reservationReference}
                  {period.reservationStatus === "PENDING_PAYMENT" ? ", waiting for payment" : ""})</>
              )}
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}
