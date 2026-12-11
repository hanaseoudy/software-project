import type { FieldErrors, Paginated } from "@/lib/api";
import type { HotelSearchResult, HotelSearchValues } from "../../../../../(public)/hotels/search-params";

export interface ItineraryHotelGroup {
  city: { cityId: string; name: string; countryCode: string };
  firstDay: { id: string; dayNumber: number; date: string };
  lastDay: { id: string; dayNumber: number; date: string };
  dayIds: string[];
  dayCount: number;
  budgetSubtotals: { currency: string; total: number }[];
}

export interface ItineraryGroupsResponse {
  itineraryId: string;
  groups: ItineraryHotelGroup[];
}

export interface ItineraryHotelValues {
  groupFirstDayId: string;
  guests: string;
  rooms: string;
}

export type ItineraryHotelPage = Paginated<HotelSearchResult>;
export type ItineraryHotelFieldErrors = FieldErrors;

type Params = Record<string, string | string[] | undefined>;
const first = (value: string | string[] | undefined) => Array.isArray(value) ? value[0] ?? "" : value ?? "";

export function valuesFromParams(params: Params): ItineraryHotelValues {
  return { groupFirstDayId: first(params.groupFirstDayId), guests: first(params.guests), rooms: first(params.rooms) };
}

export function pageFromParams(params: Params): number {
  const raw = first(params.page).trim();
  if (!/^\d+$/.test(raw)) return 1;
  const page = Number(raw);
  return Number.isSafeInteger(page) && page >= 1 ? page : 1;
}

export function groupDates(group: ItineraryHotelGroup | undefined): { checkIn: string; checkOut: string } | null {
  if (!group) return null;
  const checkOutDate = new Date(`${group.lastDay.date}T00:00:00Z`);
  if (Number.isNaN(checkOutDate.getTime())) return null;
  checkOutDate.setUTCDate(checkOutDate.getUTCDate() + 1);
  return { checkIn: group.firstDay.date, checkOut: checkOutDate.toISOString().slice(0, 10) };
}

export function hotelSearchQuery(values: ItineraryHotelValues, page = 1): string {
  const query = new URLSearchParams();
  for (const key of ["groupFirstDayId", "guests", "rooms"] as const) {
    if (values[key].trim()) query.set(key, values[key].trim());
  }
  if (page > 1) query.set("page", String(page));
  return query.toString();
}

export function hotelSearchPath(itineraryId: string, values: ItineraryHotelValues, page = 1): string {
  const query = hotelSearchQuery(values, page);
  const path = `/itineraries/${encodeURIComponent(itineraryId)}/hotels`;
  return query ? `${path}?${query}` : path;
}

export function hotelResultValues(dates: { checkIn: string; checkOut: string }, values: ItineraryHotelValues): HotelSearchValues {
  return {
    country: "", city: "", checkIn: dates.checkIn, checkOut: dates.checkOut,
    guests: values.guests, rooms: values.rooms, minPrice: "", maxPrice: "", minRating: "", sort: "",
  };
}
