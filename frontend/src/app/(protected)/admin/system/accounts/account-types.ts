// ACC-7 (ACC-14): the shapes of GET /api/admin/accounts and its filters
// (?search= up to 100 characters, ?role=user|moderator|admin, ?status=active|suspended|deactivated, ?page=).

export interface AdminAccount {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  role: string;
  status: string;
  /** ISO date-time. */
  registeredAt: string;
}

export interface AccountsPage {
  items: AdminAccount[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

export const ACCOUNTS_PATH = "/admin/system/accounts";
export const SEARCH_MAX_LENGTH = 100;

export const ROLE_FILTERS = [
  { value: "user", label: "User" },
  { value: "moderator", label: "Moderator" },
  { value: "admin", label: "Admin" },
] as const;

export const STATUS_FILTERS = [
  { value: "active", label: "Active" },
  { value: "suspended", label: "Suspended" },
  { value: "deactivated", label: "Deactivated" },
] as const;

export type RoleFilter = (typeof ROLE_FILTERS)[number]["value"];
export type StatusFilter = (typeof STATUS_FILTERS)[number]["value"];

export interface AccountFilters {
  search: string;
  role: RoleFilter | "";
  status: StatusFilter | "";
}

function first(raw: string | string[] | undefined): string {
  return (Array.isArray(raw) ? raw[0] : raw) ?? "";
}

/** The filters in the URL. An unknown role or status means "all". */
export function parseFilters(params: Record<string, string | string[] | undefined>): AccountFilters {
  const role = first(params.role);
  const status = first(params.status);
  return {
    search: first(params.search).trim(),
    role: ROLE_FILTERS.find((filter) => filter.value === role)?.value ?? "",
    status: STATUS_FILTERS.find((filter) => filter.value === status)?.value ?? "",
  };
}

function filterQuery(filters: AccountFilters, page: number): URLSearchParams {
  const query = new URLSearchParams();
  if (filters.search.trim()) query.set("search", filters.search.trim());
  if (filters.role) query.set("role", filters.role);
  if (filters.status) query.set("status", filters.status);
  if (page > 1) query.set("page", String(page));
  return query;
}

/** This page's URL for some filters and a page number (empty filters and page 1 are left out). */
export function accountsHref(filters: AccountFilters, page: number): string {
  const query = filterQuery(filters, page).toString();
  return query ? `${ACCOUNTS_PATH}?${query}` : ACCOUNTS_PATH;
}

/** The backend path for one page of accounts. */
export function accountsApiPath(filters: AccountFilters, page: number): string {
  const query = filterQuery(filters, 1);
  query.set("page", String(page));
  return `/admin/accounts?${query.toString()}`;
}

export function hasFilters(filters: AccountFilters): boolean {
  return !!(filters.search || filters.role || filters.status);
}

export function roleLabel(role: string): string {
  return ROLE_FILTERS.find((filter) => filter.value === role)?.label ?? role;
}

export function statusLabel(status: string): string {
  return STATUS_FILTERS.find((filter) => filter.value === status)?.label ?? status;
}

/** "2026-11-10T09:30:00.000Z" as "10 Nov 2026" (UTC, so it is the same day everywhere). */
export function formatRegistered(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
}
