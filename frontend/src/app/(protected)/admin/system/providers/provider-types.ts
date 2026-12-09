// ACC-9 (ACC-15): the admin provider lists GET /api/airlines and GET /api/hotels (BE-5: sorted by
// name, 10 per page, GEN-05) and this page's URL (?type=airline|hotel&page=).

export type ProviderType = "airline" | "hotel";

/** A moderator assigned to the hotel or airline (ACC-13). */
export interface ProviderModerator {
  id: string;
  name: string;
  email: string;
  /** Account status: active, suspended or deactivated (ACC-15). */
  status: string;
}

export interface ProviderItem {
  id: string;
  name: string;
  /** Airlines only. */
  code?: string;
  isActive: boolean;
  /** Who runs it; optional so the page still works with an older backend that does not send it. */
  moderators?: ProviderModerator[];
}

export interface ProvidersPage {
  items: ProviderItem[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

export const PROVIDERS_PATH = "/admin/system/providers";

export const PROVIDER_TABS: { type: ProviderType; label: string }[] = [
  { type: "airline", label: "Airlines" },
  { type: "hotel", label: "Hotels" },
];

/** The ?type= in the URL; anything else shows the airlines. */
export function parseTypeParam(raw: string | string[] | undefined): ProviderType {
  const value = Array.isArray(raw) ? raw[0] : raw;
  return value === "hotel" ? "hotel" : "airline";
}

/** This page's URL for a tab and page number (the airline tab and page 1 are left out). */
export function providersHref(type: ProviderType, page: number): string {
  const query = new URLSearchParams();
  if (type === "hotel") query.set("type", "hotel");
  if (page > 1) query.set("page", String(page));
  const qs = query.toString();
  return qs ? `${PROVIDERS_PATH}?${qs}` : PROVIDERS_PATH;
}

/** The backend list for a tab. */
export function providersApiPath(type: ProviderType, page: number): string {
  return `${type === "hotel" ? "/hotels" : "/airlines"}?page=${page}`;
}

/** "Mona Adel (mona@example.com)", plus the account status when it is not active. */
export function moderatorLabel(moderator: ProviderModerator): string {
  const label = `${moderator.name} (${moderator.email})`;
  return moderator.status && moderator.status !== "active"
    ? `${label}, ${moderator.status.charAt(0).toUpperCase()}${moderator.status.slice(1)}`
    : label;
}

export function providerLabel(provider: ProviderItem): string {
  return provider.code ? `${provider.name} (${provider.code})` : provider.name;
}
