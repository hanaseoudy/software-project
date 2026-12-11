import { ApiError } from "@/lib/api";
import { formatAirportDate } from "@/lib/format";

export interface OverviewDay {
  id: string;
  dayNumber: number;
  cityId: string;
  notes: string;
  date: string;
}
export interface ItineraryDetail {
  id: string;
  title: string;
  countryIds: string[];
  startDate: string;
  visibility: "PUBLIC" | "PRIVATE";
  dayCount: number;
  days: OverviewDay[];
  /** Only on clones (ITN-21): who wrote the original; null when unknown. */
  originalAuthorName?: string | null;
}
interface DayResponse {
  _id: string;
  dayNumber: number;
  cityId: string;
  notes?: string;
  date: string;
}
export interface CityGroup {
  city: { cityId: string; name: string; countryCode: string };
  firstDay: { id: string; dayNumber: number; date: string };
  lastDay: { id: string; dayNumber: number; date: string };
  dayIds: string[];
  dayCount: number;
  budgetSubtotals: { currency: string; total: number }[];
}
export interface GroupsResponse { itineraryId: string; groups: CityGroup[] }
export interface OverviewData {
  itinerary: ItineraryDetail;
  days: OverviewDay[];
  groups: CityGroup[];
}
export type OverviewFetch = <T>(path: string) => Promise<T>;
export const itineraryPath = (id: string) => `/itineraries/${encodeURIComponent(id)}`;
export const validItineraryId = (id: unknown): id is string => typeof id === "string" && /^[a-f\d]{24}$/i.test(id);

// Format backend date-only values in UTC; never derive a day date or a city group.
export const dateLabel = (date: string) => formatAirportDate(date, "UTC");
const countries = new Intl.DisplayNames(["en"], { type: "region" });
export const countryLabel = (code: string) => /^[A-Z]{2}$/.test(code) ? countries.of(code) ?? code : code;

export async function readOverview(fetcher: OverviewFetch, id: string): Promise<OverviewData> {
  const path = itineraryPath(id);
  // Establish ownership before loading nested data. Do not use public-read endpoints.
  const itinerary = await fetcher<ItineraryDetail>(path);
  const [rawDays, response] = await Promise.all([
    fetcher<DayResponse[]>(`${path}/days`),
    fetcher<GroupsResponse>(`${path}/groups`),
  ]);
  const days = rawDays.map(day => ({
    id: day._id, dayNumber: day.dayNumber, cityId: day.cityId,
    notes: day.notes ?? "", date: day.date,
  }));
  // Separate GETs cannot provide a shared database snapshot. Detect disagreement
  // rather than rendering stale group membership or enabling writes against it.
  const sameDay = (a: OverviewDay, b: OverviewDay | undefined) => b &&
    a.id === b.id && a.dayNumber === b.dayNumber && a.cityId === b.cityId &&
    a.date === b.date && a.notes === (b.notes ?? "");
  const grouped = response.groups.flatMap(group => group.dayIds);
  let offset = 0;
  const invalidGroups = response.groups.some(group => {
    const members = days.slice(offset, offset + group.dayCount);
    offset += group.dayCount;
    return group.dayCount < 1 || members.length !== group.dayCount ||
      group.dayIds.length !== group.dayCount ||
      members.some((day, index) => day.id !== group.dayIds[index] || day.cityId !== group.city.cityId) ||
      members[0]?.id !== group.firstDay.id || members.at(-1)?.id !== group.lastDay.id ||
      members[0]?.date !== group.firstDay.date || members.at(-1)?.date !== group.lastDay.date ||
      members[0]?.dayNumber !== group.firstDay.dayNumber || members.at(-1)?.dayNumber !== group.lastDay.dayNumber;
  });
  if (itinerary.id !== id || response.itineraryId !== id || days.length > 60 ||
      itinerary.dayCount !== days.length || itinerary.days.length !== days.length ||
      days.some((day, index) => day.dayNumber !== index + 1 || !sameDay(day, itinerary.days[index])) ||
      new Set(days.map(day => day.id)).size !== days.length ||
      grouped.length !== days.length || grouped.some((id, index) => id !== days[index]?.id) || invalidGroups) {
    throw new ApiError(409, "The itinerary changed while loading. Refresh to see its current days and groups.");
  }
  return { itinerary, days, groups: response.groups };
}
