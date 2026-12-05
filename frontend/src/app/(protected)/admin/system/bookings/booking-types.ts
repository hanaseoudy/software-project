// ACC-10 (ACC-17): the shapes of GET /api/admin/bookings and its URL filters
// (?type=flight|hotel&status=&from=&to=&page=). from/to filter the day the booking was made
// (whole days, UTC), as agreed for ACC-17's "date range". A plain module (no "use client"), so
// the server page and the client filter form can both use it.

import type { FieldErrors } from "@/lib/api";

export interface AdminBooking {
  type: "flight" | "hotel";
  id: string;
  /** null until payment confirmed the booking. */
  reference: string | null;
  user: { id: string; name: string; email: string } | null;
  provider: string | null;
  /** Check-in / check-out, or first departure / last arrival (ISO). */
  startDate: string | null;
  endDate: string | null;
  amount: number;
  currency: string;
  status: string;
  createdAt: string;
}

export interface AdminBookingsPage {
  items: AdminBooking[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

export const BOOKINGS_PATH = "/admin/system/bookings";

export const TYPE_FILTERS = [
  { value: "flight", label: "Flights" },
  { value: "hotel", label: "Hotels" },
] as const;

export const STATUS_FILTERS = [
  { value: "PENDING_PAYMENT", label: "Pending Payment" },
  { value: "CONFIRMED", label: "Confirmed" },
  { value: "COMPLETED", label: "Completed" },
  { value: "EXPIRED", label: "Expired" },
  { value: "CANCELLED", label: "Cancelled" },
] as const;

export interface BookingFilters {
  type: "" | (typeof TYPE_FILTERS)[number]["value"];
  status: "" | (typeof STATUS_FILTERS)[number]["value"];
  /** YYYY-MM-DD or "" */
  from: string;
  /** YYYY-MM-DD or "" */
  to: string;
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;

function first(raw: string | string[] | undefined): string {
  return ((Array.isArray(raw) ? raw[0] : raw) ?? "").trim();
}

/** The filters in the URL. An unknown type or status means "all"; a malformed date is ignored. */
export function parseFilters(params: Record<string, string | string[] | undefined>): BookingFilters {
  const type = first(params.type);
  const status = first(params.status);
  const from = first(params.from);
  const to = first(params.to);
  return {
    type: TYPE_FILTERS.find((filter) => filter.value === type)?.value ?? "",
    status: STATUS_FILTERS.find((filter) => filter.value === status)?.value ?? "",
    from: DAY.test(from) ? from : "",
    to: DAY.test(to) ? to : "",
  };
}

function filterQuery(filters: BookingFilters): URLSearchParams {
  const query = new URLSearchParams();
  if (filters.type) query.set("type", filters.type);
  if (filters.status) query.set("status", filters.status);
  if (filters.from) query.set("from", filters.from);
  if (filters.to) query.set("to", filters.to);
  return query;
}

/** This page's URL for some filters and a page number (empty filters and page 1 are left out). */
export function bookingsHref(filters: BookingFilters, page: number): string {
  const query = filterQuery(filters);
  if (page > 1) query.set("page", String(page));
  const qs = query.toString();
  return qs ? `${BOOKINGS_PATH}?${qs}` : BOOKINGS_PATH;
}

/** The backend request for some filters and a page. */
export function bookingsApiPath(filters: BookingFilters, page: number): string {
  const query = filterQuery(filters);
  query.set("page", String(page));
  return `/admin/bookings?${query.toString()}`;
}

export function hasFilters(filters: BookingFilters): boolean {
  return !!(filters.type || filters.status || filters.from || filters.to);
}

/** UX check only (the backend decides): the end of the range can't be before its start. */
export function validateFilters(filters: BookingFilters): FieldErrors {
  if (filters.from && filters.to && filters.to < filters.from) {
    return { to: ["The end date cannot be before the start date."] };
  }
  return {};
}

/** An ISO date as "5 Dec 2026" in UTC, so the same booking shows the same day everywhere. */
export function formatDay(iso: string | null): string {
  if (!iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
}

/** "5 Dec 2026 – 8 Dec 2026", or one day when both are the same day. */
export function formatTravelDates(start: string | null, end: string | null): string {
  const from = formatDay(start);
  const to = formatDay(end);
  if (!start && !end) return "—";
  return from === to || !end ? from : `${from} – ${to}`;
}
