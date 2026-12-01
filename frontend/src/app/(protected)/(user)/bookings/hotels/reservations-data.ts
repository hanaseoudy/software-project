// HTL-7 (HTL-20): the data of /bookings/hotels and how the URL maps to the backend.
//
// GET /api/hotel-bookings?group=upcoming|past|cancelled&page=N (owner only, ACC-11). The
// backend decides which reservation belongs to which tab (upcoming: Confirmed stays that have
// not ended; past: Completed stays; cancelled: Cancelled), paginates each group itself (10 per
// page, GEN-05) and returns the size of all three groups. Unpaid holds are never listed. The
// page sends one group and never filters.

import { formatAirportDate } from "@/lib/format";

/** One room of a reservation (backend ReservationRoomDto). */
export interface ReservationRoom {
  roomId: string;
  roomNumber: string | null;
  type: string | null;
  pricePerNight: number;
  adults: number;
  children: number;
}

/** One item of GET /api/hotel-bookings (backend ReservationSummaryDto). */
export interface ReservationSummary {
  id: string;
  /** null for a moment after payment, until HTL-17 generates it. */
  bookingReference: string | null;
  hotel: { id: string; name: string | null; address: string | null };
  rooms: ReservationRoom[];
  checkIn: string;
  checkOut: string;
  nights: number;
  adults: number;
  children: number;
  totalPrice: number;
  currency: string;
  status: string;
}

export interface ReservationCounts {
  upcoming: number;
  past: number;
  cancelled: number;
}

/** GET /api/hotel-bookings (backend MyReservationsPageDto). */
export interface MyReservationsPage {
  items: ReservationSummary[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
  group: ReservationGroup;
  counts: ReservationCounts;
}

export const TABS = [
  {
    group: "upcoming",
    label: "Upcoming",
    emptyTitle: "No upcoming hotel stays",
    emptyMessage: "When you book a hotel, the stay will appear here until it ends.",
  },
  {
    group: "past",
    label: "Past",
    emptyTitle: "No past hotel stays",
    emptyMessage: "Stays that have ended will appear here.",
  },
  {
    group: "cancelled",
    label: "Cancelled",
    emptyTitle: "No cancelled reservations",
    emptyMessage: "Reservations that are cancelled will appear here.",
  },
] as const;

export type ReservationGroup = (typeof TABS)[number]["group"];

export const LIST_HREF = "/bookings/hotels";

/** Ids that tie the tabs to their tab panel (WAI-ARIA tabs). */
export const PANEL_ID = "hotel-bookings-panel";
export const tabId = (group: ReservationGroup) => `hotel-bookings-tab-${group}`;

/** Reads `?tab=`: anything that is not one of the three groups becomes "upcoming". */
export function parseTabParam(value: string | string[] | undefined): ReservationGroup {
  const raw = Array.isArray(value) ? value[0] : value;
  return TABS.find((tab) => tab.group === raw)?.group ?? "upcoming";
}

/** URL of a tab and page. Upcoming and page 1 are the defaults, so they are left out. */
export function listHref(group: ReservationGroup, page = 1): string {
  const query = new URLSearchParams();
  if (group !== "upcoming") query.set("tab", group);
  if (page > 1) query.set("page", String(page));
  const qs = query.toString();
  return qs ? `${LIST_HREF}?${qs}` : LIST_HREF;
}

/** Backend path of a tab and page. */
export function listPath(group: ReservationGroup, page: number): string {
  return `/hotel-bookings?group=${group}&page=${page}`;
}

/**
 * Check-in and check-out are calendar days ("2026-12-20", the backend's UTC day), so they are
 * formatted in UTC with the shared formatter: "Sun 20 Dec 2026" on the server and in every browser.
 */
export const formatStayDay = (day: string) => formatAirportDate(day, "UTC");

export const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;
