// GEN-5 (GEN-07): the shapes of GET /api/admin/audit-logs and this page's URL filters
// (?action=&targetType=&from=&to=&page=). A plain module (no "use client"), so the server page
// and the client filter form can both use it.

import type { FieldErrors } from "@/lib/api";

export interface AuditLogEntry {
  id: string;
  /** name is null when the admin's account no longer exists */
  actor: { id: string; name: string | null };
  action: string;
  targetType: string;
  targetId: string;
  reportId: string | null;
  details: Record<string, unknown> | null;
  createdAt: string;
}

export interface AuditLogsPage {
  items: AuditLogEntry[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

export const AUDIT_LOGS_PATH = "/admin/system/audit-logs";

// The actions and target types the backend records today (AuditAction / AuditTargetType). The
// backend lists are open, so an unknown value is still shown, as a readable label.
export const ACTION_FILTERS = [
  { value: "ACCOUNT_SUSPENDED", label: "Account suspended" },
  { value: "ACCOUNT_REACTIVATED", label: "Account reactivated" },
  { value: "PASSWORD_RESET", label: "Password reset" },
  { value: "MODERATOR_CREATED", label: "Moderator created" },
  { value: "PROVIDER_DEACTIVATED", label: "Provider deactivated" },
  { value: "PROVIDER_REACTIVATED", label: "Provider reactivated" },
  { value: "CONTENT_HIDDEN", label: "Content hidden" },
  { value: "CONTENT_DELETED", label: "Content deleted" },
  { value: "REPORT_DISMISSED", label: "Report dismissed" },
] as const;

export const TARGET_FILTERS = [
  { value: "account", label: "Account" },
  { value: "hotel", label: "Hotel" },
  { value: "airline", label: "Airline" },
  { value: "post", label: "Post" },
  { value: "comment", label: "Comment" },
  { value: "review", label: "Review" },
  { value: "itinerary", label: "Itinerary" },
  { value: "report", label: "Report" },
] as const;

export interface AuditFilters {
  action: "" | (typeof ACTION_FILTERS)[number]["value"];
  targetType: "" | (typeof TARGET_FILTERS)[number]["value"];
  /** YYYY-MM-DD or "" */
  from: string;
  /** YYYY-MM-DD or "" */
  to: string;
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;

function first(raw: string | string[] | undefined): string {
  return ((Array.isArray(raw) ? raw[0] : raw) ?? "").trim();
}

/** The filters in the URL. Unknown values mean "all"; a malformed date is ignored. */
export function parseFilters(params: Record<string, string | string[] | undefined>): AuditFilters {
  const action = first(params.action);
  const targetType = first(params.targetType);
  const from = first(params.from);
  const to = first(params.to);
  return {
    action: ACTION_FILTERS.find((filter) => filter.value === action)?.value ?? "",
    targetType: TARGET_FILTERS.find((filter) => filter.value === targetType)?.value ?? "",
    from: DAY.test(from) ? from : "",
    to: DAY.test(to) ? to : "",
  };
}

/** This page's URL for some filters and a page number (empty filters and page 1 are left out). */
export function auditLogsHref(filters: AuditFilters, page: number): string {
  const query = new URLSearchParams();
  if (filters.action) query.set("action", filters.action);
  if (filters.targetType) query.set("targetType", filters.targetType);
  if (filters.from) query.set("from", filters.from);
  if (filters.to) query.set("to", filters.to);
  if (page > 1) query.set("page", String(page));
  const qs = query.toString();
  return qs ? `${AUDIT_LOGS_PATH}?${qs}` : AUDIT_LOGS_PATH;
}

/**
 * The backend request. The backend reads a date alone as 00:00 UTC, so "to" is sent as the last
 * millisecond of that day: both days are included.
 */
export function auditLogsApiPath(filters: AuditFilters, page: number): string {
  const query = new URLSearchParams();
  if (filters.action) query.set("action", filters.action);
  if (filters.targetType) query.set("targetType", filters.targetType);
  if (filters.from) query.set("from", filters.from);
  if (filters.to) query.set("to", `${filters.to}T23:59:59.999Z`);
  query.set("page", String(page));
  return `/admin/audit-logs?${query.toString()}`;
}

export function hasFilters(filters: AuditFilters): boolean {
  return !!(filters.action || filters.targetType || filters.from || filters.to);
}

/** UX check only (the backend decides): the end of the range can't be before its start. */
export function validateFilters(filters: AuditFilters): FieldErrors {
  if (filters.from && filters.to && filters.to < filters.from) {
    return { to: ["The end date cannot be before the start date."] };
  }
  return {};
}

/** "ACCOUNT_SUSPENDED" → "Account suspended"; unknown actions are made readable the same way. */
export function actionLabel(action: string): string {
  const known = ACTION_FILTERS.find((filter) => filter.value === action);
  if (known) return known.label;
  const words = action.toLowerCase().replace(/_/g, " ");
  return words.charAt(0).toUpperCase() + words.slice(1);
}

export function targetLabel(targetType: string): string {
  const known = TARGET_FILTERS.find((filter) => filter.value === targetType);
  if (known) return known.label;
  return targetType.charAt(0).toUpperCase() + targetType.slice(1);
}

/** "providerType" → "Provider type" */
function keyLabel(key: string): string {
  const words = key.replace(/([a-z0-9])([A-Z])/g, "$1 $2").replace(/_/g, " ").toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** The details object as readable "Label: value" lines (the backend keeps it short and non-secret). */
export function detailLines(details: Record<string, unknown> | null): string[] {
  if (!details) return [];
  return Object.entries(details)
    .filter(([, value]) => value !== null && value !== undefined && value !== "")
    .map(([key, value]) => `${keyLabel(key)}: ${typeof value === "object" ? JSON.stringify(value) : String(value)}`);
}

/** An ISO date-time as "17 Nov 2026, 10:00 UTC", the same everywhere. */
export function formatWhen(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  const day = date.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
  const time = date.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "UTC" });
  return `${day}, ${time} UTC`;
}
