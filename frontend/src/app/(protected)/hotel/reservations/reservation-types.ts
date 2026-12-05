// HTL-14 (HTL-22): the shapes of GET /api/hotels/:id/reservations (HotelReservationsPageDto)
// and the status filter the endpoint accepts (?status=CONFIRMED, COMPLETED or CANCELLED).

export interface ReservationGuest {
  id: string;
  name: string | null;
  email: string | null;
}

export interface HotelReservation {
  id: string;
  bookingReference: string | null;
  guest: ReservationGuest;
  /** Calendar days, "YYYY-MM-DD". */
  checkIn: string;
  checkOut: string;
  roomCount: number;
  totalPrice: number;
  /** CONFIRMED, COMPLETED or CANCELLED. */
  status: string;
}

export interface HotelReservationsPage {
  items: HotelReservation[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

export const STATUS_FILTERS = [
  { value: "CONFIRMED", label: "Confirmed" },
  { value: "COMPLETED", label: "Completed" },
  { value: "CANCELLED", label: "Cancelled" },
] as const;

export type StatusFilter = (typeof STATUS_FILTERS)[number]["value"];

/** The ?status= value when it is one the backend accepts; anything else means "all". */
export function parseStatusParam(raw: string | string[] | undefined): StatusFilter | null {
  const value = Array.isArray(raw) ? raw[0] : raw;
  return STATUS_FILTERS.find((filter) => filter.value === value)?.value ?? null;
}

/** The page's URL for a filter and page number (page 1 and "all" are left out). */
export function reservationsHref(status: StatusFilter | null, page: number): string {
  const params = new URLSearchParams();
  if (status) params.set("status", status);
  if (page > 1) params.set("page", String(page));
  const query = params.toString();
  return query ? `/hotel/reservations?${query}` : "/hotel/reservations";
}

/** The backend path for one page of reservations. */
export function reservationsPath(hotelId: string, status: StatusFilter | null, page: number): string {
  const query = new URLSearchParams({ page: String(page) });
  if (status) query.set("status", status);
  return `/hotels/${encodeURIComponent(hotelId)}/reservations?${query.toString()}`;
}

/** A calendar day ("2026-12-20") as "20 Dec 2026", without any time zone shift. */
export function formatStayDay(day: string): string {
  const date = new Date(`${day}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return day;
  return date.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
}
