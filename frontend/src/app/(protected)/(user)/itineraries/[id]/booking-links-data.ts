import type { FlightBookingCard } from "../../bookings/flights/bookings-data";
import type { ReservationSummary } from "../../bookings/hotels/reservations-data";
import type { OverviewDay } from "./overview-data";

export interface BookingAllocation { dayId: string; date: string; category: "ACCOMMODATION" | "INTERCITY_TRANSPORT"; amount: number }
export interface ItineraryBookingLink {
  id: string; itineraryId: string; bookingType: "flight" | "hotel"; bookingId: string;
  bookingReference: string | null; bookingStatus: string | null;
  state: "ACTIVE" | "INACTIVE" | "INACCESSIBLE"; reason: string | null;
  currency: string | null; bookingAmount: number | null; dayIds: string[]; allocations: BookingAllocation[];
}
export interface BookingLinksPage { items: ItineraryBookingLink[]; total: number; page: number; pageSize: number; totalPages: number }
export interface FlightBookingsPage { items: FlightBookingCard[]; total: number; page: number; pageSize: number }
export interface HotelBookingsPage { items: ReservationSummary[]; total: number; page: number; pageSize: number; totalPages: number }
export type EligibleBooking = { type: "flight"; booking: FlightBookingCard } | { type: "hotel"; booking: ReservationSummary };

export const bookingLinksPath = (id: string) => `/itineraries/${encodeURIComponent(id)}/bookings`;
/** One page (GEN-05: 10 per page) of the itinerary's booking links. */
export const bookingLinksPagePath = (id: string, page: number) => page > 1 ? `${bookingLinksPath(id)}?page=${page}` : bookingLinksPath(id);

/** The calendar day (YYYY-MM-DD) of an instant in an airport's time zone (GEN-06); UTC if the zone is unknown. */
export function airportDay(instant: string, timeZone: string | undefined): string {
  if (!timeZone) return instant.slice(0, 10);
  try {
    const parts = new Intl.DateTimeFormat("en-US", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date(instant));
    const part = (type: string) => parts.find(item => item.type === type)?.value ?? "";
    return `${part("year")}-${part("month")}-${part("day")}`;
  } catch {
    return instant.slice(0, 10);
  }
}
export const eligible = (status: string) => status === "CONFIRMED" || status === "COMPLETED";

export function matchingDays(type: EligibleBooking["type"], booking: FlightBookingCard | ReservationSummary, days: OverviewDay[]): string[] {
  if (type === "hotel") {
    const stay = booking as ReservationSummary;
    return days.filter(day => day.date >= stay.checkIn && day.date < stay.checkOut).map(day => day.id);
  }
  const flight = booking as FlightBookingCard;
  // The day the traveller lands, in the arrival airport's local time.
  const arrivalDate = airportDay(flight.outbound.arrivalUtc, flight.outbound.to?.timezone);
  return days.filter(day => day.date === arrivalDate).map(day => day.id);
}
