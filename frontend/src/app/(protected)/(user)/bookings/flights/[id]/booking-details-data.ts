// FLT-8 (FLT-25, FLT-26, PAY-03): the data of /bookings/flights/[id] and the rules the page uses.
//
// GET /api/flight-bookings/:id (owner only, ACC-11): the booking summary (backend
// utils/booking-summary.ts) plus the booking reference and the latest refund, if any.
// GET /api/flight-bookings/:id/cancellation-quote: the refund the user would get now (FLT-09 tiers).
// POST /api/flight-bookings/:id/cancel { confirm: true }: cancels it and creates the refund (PAY-03).
// The backend checks every rule again (owner, CONFIRMED, before departure); the page only hides
// what can't be done.

import type { RefundStatusValue } from "@/components/payments/refund-status-badge";

import type {
  ConfirmationFlight,
  ConfirmationPassenger,
  FlightBookingSummary,
} from "../../../flight-bookings/[id]/confirmation/confirmation-data";

export interface DetailsPassenger extends ConfirmationPassenger {
  dateOfBirth?: string;
  documentType?: string;
  documentNumber?: string;
}

/** The refund the details endpoint returns with the booking (backend findMineById). */
export interface BookingRefund {
  id: string;
  amount: number;
  currency: string;
  status: RefundStatusValue;
  reason: string | null;
  processedAt: string | null;
}

/** GET /api/flight-bookings/:id. */
export interface FlightBookingDetails extends Omit<FlightBookingSummary, "passengers"> {
  flights: ConfirmationFlight[];
  passengers: DetailsPassenger[];
  /** Set once the booking is confirmed (FLT-23); null before that. */
  bookingReference: string | null;
  refund: BookingRefund | null;
}

/** GET /api/flight-bookings/:id/cancellation-quote. */
export interface CancellationQuote {
  bookingId: string;
  departureTime: string;
  paidAmount: number;
  currency: string;
  refundAmount: number;
  refundPercent: number;
  appliedPolicy: { daysRemaining?: number; daysBeforeDeparture?: number; refundPercent: number };
}

/** POST /api/flight-bookings/:id/cancel. */
export interface CancellationResult {
  bookingId: string;
  status: string;
  refund: { id: string; amount: number; currency: string; status: RefundStatusValue } | null;
  refundAmount: number;
  /** The booking is cancelled but the refund could not be created. */
  warning?: string;
}

export const LIST_HREF = "/bookings/flights";

export function detailsPath(bookingId: string): string {
  return `/flight-bookings/${encodeURIComponent(bookingId)}`;
}

/** FLT-26: cancelling is blocked once the outbound flight has departed. */
export function hasDeparted(booking: FlightBookingDetails, now: Date = new Date()): boolean {
  const outbound = booking.flights.find((flight) => flight.segment === "OUTBOUND") ?? booking.flights[0];
  return !!outbound && new Date(outbound.departureTime).getTime() <= now.getTime();
}

/** FLT-26: only a Confirmed booking can be cancelled, and only before departure. */
export function canCancel(booking: FlightBookingDetails, now: Date = new Date()): boolean {
  return booking.status === "CONFIRMED" && !hasDeparted(booking, now);
}

/** FLT-23: the backend serves the e-ticket for Confirmed and Completed bookings that have a reference. */
export function hasETicket(booking: FlightBookingDetails): boolean {
  return (booking.status === "CONFIRMED" || booking.status === "COMPLETED") && !!booking.bookingReference;
}
