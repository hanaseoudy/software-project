// BON-01: the URL filters of /admin/system/analytics and the backend request they make.
// A plain module (no "use client"), so both the server page and the client filter form
// can call these functions.

import type { FieldErrors, Paginated } from "@/lib/api";

export const ANALYTICS_PATH = "/admin/system/analytics";

export type ProviderType = "" | "flight" | "hotel";

export interface AnalyticsFilterValues {
  type: ProviderType;
  /** YYYY-MM-DD or "" */
  from: string;
  /** YYYY-MM-DD or "" */
  to: string;
}

export interface ProviderRow {
  /** The row's provider kind (the `type` filter uses "flight" / "hotel"). */
  type: "airline" | "hotel";
  id: string;
  name: string | null;
  bookings: number;
  cancelled: number;
  revenue: number;
  averageBookingValue: number;
}

/** GET /api/admin/analytics/providers */
export interface ProviderAnalytics extends Paginated<ProviderRow> {
  period: { from: string | null; to: string | null };
  currency: string;
  summary: { bookings: number; cancelled: number; revenue: number };
}

export type SearchParams = Record<string, string | string[] | undefined>;

function first(value: string | string[] | undefined): string {
  return (Array.isArray(value) ? value[0] : value)?.trim() ?? "";
}

/** Reads the filters from the URL; an unknown type means "both". */
export function readFilters(params: SearchParams): AnalyticsFilterValues {
  const type = first(params.type);
  return {
    type: type === "flight" || type === "hotel" ? type : "",
    from: first(params.from),
    to: first(params.to),
  };
}

function filterQuery(values: AnalyticsFilterValues): URLSearchParams {
  const query = new URLSearchParams();
  if (values.type) query.set("type", values.type);
  if (values.from) query.set("from", values.from);
  if (values.to) query.set("to", values.to);
  return query;
}

/** The page URL for these filters (page 1; empty filters are left out). */
export function filtersHref(values: AnalyticsFilterValues): string {
  const text = filterQuery(values).toString();
  return text ? `${ANALYTICS_PATH}?${text}` : ANALYTICS_PATH;
}

/** The backend request for these filters and page. */
export function analyticsPath(values: AnalyticsFilterValues, page: number): string {
  const query = filterQuery(values);
  query.set("page", String(page));
  return `/admin/analytics/providers?${query.toString()}`;
}

/** UX check only (the backend decides): the end of the period cannot be before its start. */
export function validateFilters(values: AnalyticsFilterValues): FieldErrors {
  if (values.from && values.to && values.to < values.from) {
    return { to: ["The end date cannot be before the start date."] };
  }
  return {};
}

function formatDay(value: string): string {
  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isNaN(date.getTime())
    ? value
    : date.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
}

/** "1 Nov 2026 to 30 Nov 2026", "From …", "Until …" or "All time". */
export function periodText(from: string | null | undefined, to: string | null | undefined): string {
  if (from && to) return `${formatDay(from)} to ${formatDay(to)}`;
  if (from) return `From ${formatDay(from)}`;
  if (to) return `Until ${formatDay(to)}`;
  return "All time";
}
