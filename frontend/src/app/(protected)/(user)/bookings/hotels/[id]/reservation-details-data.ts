// HTL-8 (HTL-20, HTL-21, HTL-23, PAY-03): the data of /bookings/hotels/[id] and the rules the page uses.
//
// GET  /api/hotel-bookings/:id                      owner only (ACC-11): the reservation, its refund and review
// GET  /api/hotel-bookings/:id/cancellation-quote   the refund the hotel's tiers give now (HTL-10)
// POST /api/hotel-bookings/:id/cancel               { expectedRefundAmount }: the whole reservation
// POST /api/hotel-bookings/:id/review               { rating, comment? } once it is Completed
// PATCH / DELETE /api/reviews/:id                   edit or delete that review
// The backend checks every rule again (owner, Confirmed, before check-in, Completed, one review);
// the page only hides what can't be done.

import type { Refund } from "@/components/payments/refund-status-badge";

import type { HotelReservation } from "../../../hotel-bookings/[id]/confirmation/reservation-data";

/** HTL-23: one rating (1-5) and an optional text of up to 1000 characters. */
export const REVIEW_COMMENT_MAX_LENGTH = 1000;
export const RATINGS = [1, 2, 3, 4, 5] as const;

/** POST /api/hotel-bookings/:id/review and PATCH /api/reviews/:id (backend ReviewResponseDto). */
export interface Review {
  id: string;
  reservationId: string;
  hotelId: string;
  rating: number;
  comment: string | null;
  createdAt: string;
  updatedAt: string;
}

/** GET /api/hotel-bookings/:id (backend ReservationDetailsDto). */
export interface ReservationDetails extends HotelReservation {
  holdExpiresAt: string | null;
  createdAt: string;
  refund: Refund | null;
  /** HTL-23: the guest's own review of this reservation, or null (to edit or delete it after a reload). */
  review?: Review | null;
}

/** GET /api/hotel-bookings/:id/cancellation-quote (backend CancellationQuoteDto). */
export interface ReservationCancellationQuote {
  reservationId: string;
  bookingReference: string | null;
  checkIn: string;
  totalPrice: number;
  currency: string;
  daysBeforeCheckIn: number;
  appliedTier: { daysBeforeCheckIn: number; refundPercentage: number } | null;
  refundPercentage: number;
  refundAmount: number;
}

/** POST /api/hotel-bookings/:id/cancel (backend CancelReservationResultDto). */
export interface ReservationCancellationResult {
  id: string;
  status: string;
  refundAmount: number;
  currency: string;
  refund: Refund | null;
  /** Set only when the reservation was cancelled but the refund could not be started. */
  refundError: string | null;
}

export const LIST_HREF = "/bookings/hotels";

export function reservationPath(reservationId: string): string {
  return `/hotel-bookings/${encodeURIComponent(reservationId)}`;
}

/** Today as a calendar day in UTC, the same day the backend uses for check-in ("2026-12-20"). */
export function todayUtc(now: Date = new Date()): string {
  return now.toISOString().slice(0, 10);
}

/** HTL-21: only a Confirmed reservation can be cancelled, and only before its check-in date. */
export function canCancel(reservation: ReservationDetails, now: Date = new Date()): boolean {
  return reservation.status === "CONFIRMED" && reservation.checkIn.slice(0, 10) > todayUtc(now);
}

/** HTL-23: a review can be written once the stay is Completed (check-out has passed). */
export function canReview(reservation: ReservationDetails): boolean {
  return reservation.status === "COMPLETED";
}

/** HTL-23: the same checks as the backend DTOs (UX only, GEN-13). */
export function validateReview(rating: number | null, comment: string): Record<string, string[]> {
  const errors: Record<string, string[]> = {};
  if (rating === null) errors.rating = ["Choose a rating from 1 to 5."];
  if (comment.trim().length > REVIEW_COMMENT_MAX_LENGTH) {
    errors.comment = [`The review can have at most ${REVIEW_COMMENT_MAX_LENGTH} characters.`];
  }
  return errors;
}
