// FLT-6 (FLT-23): the data of /flight-bookings/[id]/confirmation and how the page reads it.
//
// GET /api/flight-bookings/:id/confirmation answers 200 only for the owner's CONFIRMED or
// COMPLETED booking that already has its booking reference. Every other status answers
// 409 with no status in the body, so on a 409 the page reads the real status from
// GET /api/flight-bookings/:id/summary (FLT-21, owner only) to tell apart a payment that
// is still being confirmed (PAY-01 webhook) from an Expired or Cancelled booking (GEN-11).
// Another user's booking is 404 on both endpoints (403 is treated the same way).

import { isApiError } from "@/lib/api";

/** Airport of a flight (backend utils/booking-summary.ts SummaryAirport). */
export interface ConfirmationAirport {
  iataCode: string;
  name: string;
  city: string;
  timezone: string;
}

export interface ConfirmationFlight {
  segment: string;
  flightNumber: string;
  airlineName: string;
  departureAirport: ConfirmationAirport;
  arrivalAirport: ConfirmationAirport;
  departureTime: string;
  arrivalTime: string;
  durationMinutes: number;
}

/** The passenger fields this page shows. */
export interface ConfirmationPassenger {
  firstName: string;
  lastName: string;
  type: string;
  baggage: { weightKg: number; isExtra: boolean }[];
  extraBags: number;
}

/** GET /api/flight-bookings/:id/summary (the fields this page uses). */
export interface FlightBookingSummary {
  bookingId: string;
  status: string;
  tripType: string;
  cabinClass: string;
  flights: ConfirmationFlight[];
  passengers: ConfirmationPassenger[];
  pricing: { currency: string; fareTotal: number; baggageFees: number; total: number };
}

/** GET /api/flight-bookings/:id/confirmation: the summary plus the booking reference. */
export interface FlightBookingConfirmation extends FlightBookingSummary {
  bookingReference: string;
}

/**
 * How long the page waits for the payment webhook. One request at a time, every 3 seconds,
 * for at most 60 seconds (the same limit the Stripe card form waits for "succeeded").
 */
export const CONFIRMATION_POLLING = { intervalMs: 3000, timeoutMs: 60_000 };

export type BookingCheck =
  | { kind: "confirmed"; booking: FlightBookingConfirmation }
  | { kind: "waiting" }
  | { kind: "closed"; status: "EXPIRED" | "CANCELLED" }
  | { kind: "error"; error: unknown };

/** serverFetch on the server, apiFetch in the browser. */
type FetchJson = <T>(path: string) => Promise<T>;

/** Loads the confirmation; on a 409, uses the real status to decide what the page shows. */
export async function checkBooking(fetchJson: FetchJson, bookingId: string): Promise<BookingCheck> {
  const path = `/flight-bookings/${encodeURIComponent(bookingId)}`;
  try {
    return { kind: "confirmed", booking: await fetchJson<FlightBookingConfirmation>(`${path}/confirmation`) };
  } catch (error) {
    if (!isApiError(error) || error.status !== 409) return { kind: "error", error };
  }

  try {
    const { status } = await fetchJson<FlightBookingSummary>(`${path}/summary`);
    switch (status) {
      case "PENDING_PAYMENT": // paid, but the webhook has not confirmed it yet
      case "CONFIRMED": // confirmed, the booking reference is still being generated
      case "COMPLETED":
        return { kind: "waiting" };
      case "EXPIRED":
        return { kind: "closed", status: "EXPIRED" };
      case "CANCELLED":
        return { kind: "closed", status: "CANCELLED" };
      default:
        return { kind: "error", error: undefined };
    }
  } catch (error) {
    return { kind: "error", error };
  }
}

/** 404 (unknown or another user's booking), 403 and 400 (invalid id) all mean "no booking to show". */
export function isMissingBooking(error: unknown): boolean {
  return isApiError(error) && (error.status === 404 || error.status === 403 || error.status === 400);
}

/** The name the backend gives the e-ticket file (Content-Disposition). */
export function eTicketFileName(bookingReference: string): string {
  return `e-ticket-${bookingReference}.pdf`;
}

/** "PREMIUM_ECONOMY" -> "Premium economy", "ROUND_TRIP" -> "Round trip". */
export function humanize(value: string): string {
  const text = value.toLowerCase().replace(/_/g, " ");
  return text.charAt(0).toUpperCase() + text.slice(1);
}
