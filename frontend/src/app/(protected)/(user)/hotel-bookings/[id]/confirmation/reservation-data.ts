// HTL-6 (HTL-17): the data of /hotel-bookings/[id]/confirmation and how the page reads it.
//
// GET /api/hotel-bookings/:id (owner only, ACC-11) returns PENDING_PAYMENT, CONFIRMED,
// COMPLETED (a Confirmed stay that has ended) or CANCELLED. The Stripe webhook confirms the
// reservation (PAY-01) and a moment later the booking reference is generated, so a
// reservation is shown as confirmed only when its status is CONFIRMED or COMPLETED AND it
// has a bookingReference. Another guest's reservation, an unknown id and an EXPIRED hold
// all answer 404 (the backend never returns an expired reservation).

import { isApiError } from "@/lib/api";

/** One room of the reservation (backend ReservationRoomDto). */
export interface ReservationRoom {
  roomId: string;
  roomNumber: string | null;
  type: string | null;
  pricePerNight: number;
  adults: number;
  children: number;
}

/** GET /api/hotel-bookings/:id (backend ReservationDetailsDto, the fields this page uses). */
export interface HotelReservation {
  id: string;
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

/** A reservation that has its booking reference (what the confirmation shows). */
export type ConfirmedReservation = HotelReservation & { bookingReference: string };

/**
 * How long the page waits for the payment webhook and the booking reference. One request at
 * a time, every 3 seconds, for at most 60 seconds (the same limit the Stripe card form waits).
 */
export const CONFIRMATION_POLLING = { intervalMs: 3000, timeoutMs: 60_000 };

export type ReservationCheck =
  | { kind: "confirmed"; reservation: ConfirmedReservation }
  | { kind: "waiting" }
  | { kind: "cancelled"; reservation: HotelReservation }
  | { kind: "error"; error: unknown };

/** serverFetch on the server, apiFetch in the browser. */
type FetchJson = <T>(path: string) => Promise<T>;

/** Loads the reservation and decides from its status (and reference) what the page shows. */
export async function checkReservation(fetchJson: FetchJson, reservationId: string): Promise<ReservationCheck> {
  let reservation: HotelReservation;
  try {
    reservation = await fetchJson<HotelReservation>(`/hotel-bookings/${encodeURIComponent(reservationId)}`);
  } catch (error) {
    return { kind: "error", error };
  }

  switch (reservation.status) {
    case "CONFIRMED":
    case "COMPLETED": {
      const reference = reservation.bookingReference;
      // Paid, but the reference is still being generated: wait for it.
      return reference ? { kind: "confirmed", reservation: { ...reservation, bookingReference: reference } } : { kind: "waiting" };
    }
    case "PENDING_PAYMENT": // paid, the webhook has not confirmed it yet
      return { kind: "waiting" };
    case "CANCELLED":
      return { kind: "cancelled", reservation };
    default:
      return { kind: "error", error: undefined };
  }
}

/** 404 (unknown, another guest's, or an expired hold), 403 and 400: no reservation to show. */
export function isUnavailable(error: unknown): boolean {
  return isApiError(error) && (error.status === 404 || error.status === 403 || error.status === 400);
}

export const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;
