import { pageHref } from "@/components/pagination";
import type { Paginated } from "@/lib/api";

// GET /api/itineraries returns country codes and a date-only UTC startDate.
// updatedAt is deliberately absent: the backend sorts globally before pagination.
export interface MyItinerary {
  id: string;
  title: string;
  countryIds: string[];
  startDate: string;
  visibility: "PUBLIC" | "PRIVATE";
  dayCount: number;
}
export type MyItinerariesPage = Paginated<MyItinerary>;

export const NEW_ITINERARY_HREF = "/itineraries/new";
export const myItinerariesHref = (page = 1) => pageHref("/itineraries", null, page);
export const myItinerariesPath = (page: number) => `/itineraries?page=${page}`;

// The dedicated detail page is not implemented yet. Use the existing owner editor.
export const itineraryHref = (id: string) => `/itineraries/${encodeURIComponent(id)}/edit`;

const countryNames = new Intl.DisplayNames(["en"], { type: "region" });
export function countryName(code: string): string {
  // Preserve unfamiliar legacy values rather than allowing Intl to throw.
  return /^[A-Z]{2}$/.test(code) ? countryNames.of(code) ?? code : code;
}
export function startDateLabel(date: string): string {
  const parsed = new Date(`${date}T00:00:00.000Z`);
  if (Number.isNaN(parsed.getTime())) return date;
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric", month: "short", year: "numeric", timeZone: "UTC",
  }).format(parsed);
}
