import type { FieldErrors, Paginated } from "@/lib/api";

export interface PublicItinerary {
  id: string;
  title: string;
  countryIds: string[];
  startDate: string;
  visibility: "PUBLIC";
  dayCount: number;
}

export type ExploreParams = Record<string, string | string[] | undefined>;

export interface ExploreValues {
  keyword: string;
  country: string;
  city: string;
  minDays: string;
  maxDays: string;
}

const first = (value: string | string[] | undefined): string => Array.isArray(value) ? value[0] ?? "" : value ?? "";

export function valuesFromParams(params: ExploreParams): ExploreValues {
  return {
    keyword: first(params.keyword),
    country: first(params.country),
    city: first(params.city),
    minDays: first(params.minDays),
    maxDays: first(params.maxDays),
  };
}

export function pageFromParams(params: ExploreParams): number {
  const raw = first(params.page).trim();
  if (!/^\d+$/.test(raw)) return 1;
  const page = Number(raw);
  return Number.isSafeInteger(page) && page >= 1 ? page : 1;
}

export function exploreQuery(values: ExploreValues, page: number): string {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(values)) if (value.trim()) query.set(key, value.trim());
  if (page > 1) query.set("page", String(page));
  return query.toString();
}

export function explorePath(values: ExploreValues, page = 1): string {
  const query = exploreQuery(values, page);
  return query ? `/explore?${query}` : "/explore";
}

export function publicSearchPath(values: ExploreValues, page: number): string {
  const query = exploreQuery(values, page);
  return query ? `/itineraries/public/search?${query}` : "/itineraries/public/search";
}

export type ExploreResult = Paginated<PublicItinerary>;
export type ExploreError = { message?: string; fieldErrors?: FieldErrors };
