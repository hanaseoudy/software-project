// FLT-7 (FLT-25): the data of /bookings/flights and how the URL maps to the backend.
//
// GET /api/flight-bookings?group=upcoming|past|cancelled&page=N (owner only, ACC-11).
// The backend decides which booking belongs to which tab (Cancelled: CANCELLED; Past:
// COMPLETED or already departed; Upcoming: the other CONFIRMED ones) and paginates each
// group itself (10 per page, GEN-05), so the page sends one group and never filters.

/** Airline of a flight (populated: name, code). */
export interface CardAirline {
  name: string;
  code: string;
}

/** Airport of a flight (populated: iataCode, city, timezone). */
export interface CardAirport {
  iataCode: string;
  city: string;
  timezone: string;
}

/** One flight of a booking card (backend toCard leg). */
export interface CardLeg {
  flightNumber: string;
  airline: CardAirline | null;
  from: CardAirport | null;
  to: CardAirport | null;
  departureUtc: string;
  arrivalUtc: string;
}

/** One item of GET /api/flight-bookings (the fields this page uses). */
export interface FlightBookingCard {
  id: string;
  /** Missing for a few minutes after payment, until FLT-23 generates it. */
  bookingReference?: string;
  status: string;
  tripType: string;
  cabinClass: string;
  passengers: string[];
  outbound: CardLeg;
  return?: CardLeg;
}

/** GET /api/flight-bookings. The backend sends no totalPages (see totalPagesOf). */
export interface FlightBookingsPage {
  items: FlightBookingCard[];
  page: number;
  pageSize: number;
  total: number;
}

export const TABS = [
  {
    group: "upcoming",
    label: "Upcoming",
    emptyTitle: "No upcoming flights",
    emptyMessage: "When you book a flight, it will appear here until it departs.",
  },
  {
    group: "past",
    label: "Past",
    emptyTitle: "No past flights",
    emptyMessage: "Flights you have taken will appear here.",
  },
  {
    group: "cancelled",
    label: "Cancelled",
    emptyTitle: "No cancelled flights",
    emptyMessage: "Bookings you or the airline cancel will appear here.",
  },
] as const;

export type BookingGroup = (typeof TABS)[number]["group"];

export const LIST_HREF = "/bookings/flights";

/** Ids that tie the tabs to their tab panel (WAI-ARIA tabs). */
export const PANEL_ID = "flight-bookings-panel";
export const tabId = (group: BookingGroup) => `flight-bookings-tab-${group}`;

/** Reads `?tab=`: anything that is not one of the three groups becomes "upcoming". */
export function parseTabParam(value: string | string[] | undefined): BookingGroup {
  const raw = Array.isArray(value) ? value[0] : value;
  return TABS.find((tab) => tab.group === raw)?.group ?? "upcoming";
}

/** URL of a tab and page. Upcoming and page 1 are the defaults, so they are left out. */
export function listHref(group: BookingGroup, page = 1): string {
  const query = new URLSearchParams();
  if (group !== "upcoming") query.set("tab", group);
  if (page > 1) query.set("page", String(page));
  const qs = query.toString();
  return qs ? `${LIST_HREF}?${qs}` : LIST_HREF;
}

/** Backend path of a tab and page. */
export function listPath(group: BookingGroup, page: number): string {
  return `/flight-bookings?group=${group}&page=${page}`;
}

/** GEN-05: pages of the list, from the total and page size the backend returns. */
export function totalPagesOf(data: Pick<FlightBookingsPage, "total" | "pageSize">): number {
  return data.pageSize > 0 ? Math.ceil(data.total / data.pageSize) : 0;
}

/** "PREMIUM_ECONOMY" -> "Premium economy", "ROUND_TRIP" -> "Round trip". */
export function humanize(value: string): string {
  const text = value.toLowerCase().replace(/_/g, " ");
  return text.charAt(0).toUpperCase() + text.slice(1);
}
