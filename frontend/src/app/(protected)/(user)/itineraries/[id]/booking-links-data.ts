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
export const eligible = (status: string) => status === "CONFIRMED" || status === "COMPLETED";

export function matchingDays(type: EligibleBooking["type"], booking: FlightBookingCard | ReservationSummary, days: OverviewDay[]): string[] {
  if (type === "hotel") {
    const stay = booking as ReservationSummary;
    return days.filter(day => day.date >= stay.checkIn && day.date < stay.checkOut).map(day => day.id);
  }
  const flight = booking as FlightBookingCard;
  const arrivalDate = flight.outbound.arrivalUtc.slice(0, 10);
  return days.filter(day => day.date === arrivalDate).map(day => day.id);
}
