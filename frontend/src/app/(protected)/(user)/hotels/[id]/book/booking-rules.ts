// HTL-3 (HTL-16, HTL-18): the rules of the hotel booking form, kept apart from the UI so
// they can be tested on their own. They mirror the backend's checks in
// POST /api/hotel-bookings (HoldHotelBookingDto + HotelBookingsService.createHold); the
// backend stays the authority (GEN-13).

import type { FieldErrors } from "@/lib/api";

/** One free room, as GET /api/hotels/:id?checkIn&checkOut returns it in availableRooms. */
export interface AvailableRoom {
  id: string;
  roomNumber: string;
  type: string;
  beds: number;
  maxOccupancy: number;
  pricePerNight: number;
  currency: string;
  nights: number;
  totalStayPrice: number;
}

export interface RoomGuests {
  adults: number;
  children: number;
}

/** A room starts with one adult when it is selected; the user can change it. */
export const NEW_ROOM_GUESTS: RoomGuests = { adults: 1, children: 0 };

/** Selected room id -> its guests. */
export type Selection = Record<string, RoomGuests>;

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const DAY_MS = 24 * 60 * 60 * 1000;

function parseDay(value: string | undefined): number | null {
  if (!value || !DAY.test(value)) return null;
  const time = Date.parse(`${value}T00:00:00Z`);
  if (Number.isNaN(time) || new Date(time).toISOString().slice(0, 10) !== value) return null;
  return time;
}

/** Number of nights between two YYYY-MM-DD days, or 0 when the dates are not a valid stay. */
export function nightsBetween(checkIn: string | undefined, checkOut: string | undefined): number {
  const start = parseDay(checkIn);
  const end = parseDay(checkOut);
  if (start === null || end === null || end <= start) return 0;
  return Math.round((end - start) / DAY_MS);
}

/** Today as YYYY-MM-DD in UTC, as the backend compares it. */
export function todayUtc(now: Date = new Date()): string {
  return now.toISOString().slice(0, 10);
}

/** HTL-18: real dates, check-out after check-in, check-in not in the past. */
export function validateStay(checkIn: string | undefined, checkOut: string | undefined, today = todayUtc()): FieldErrors {
  const errors: FieldErrors = {};
  if (parseDay(checkIn) === null) errors.checkIn = ["Choose a check-in date."];
  else if (checkIn! < today) errors.checkIn = ["Check-in cannot be in the past."];
  if (parseDay(checkOut) === null) errors.checkOut = ["Choose a check-out date."];
  else if (!errors.checkIn && checkOut! <= checkIn!) errors.checkOut = ["Check-out must be after check-in."];
  return errors;
}

/** HTL-16: total = sum over the selected rooms of nights x that room's price per night. */
export function totalPrice(rooms: AvailableRoom[], selection: Selection, nights: number): number {
  const cents = rooms
    .filter((room) => selection[room.id])
    .reduce((sum, room) => sum + Math.round(room.pricePerNight * 100) * nights, 0);
  return cents / 100;
}

/**
 * HTL-16: at least one room, at least one adult in the whole reservation (not per room),
 * and no room over its maximum occupancy. Errors are keyed "rooms" for the reservation and
 * "rooms.<roomId>" for one room.
 */
export function validateSelection(rooms: AvailableRoom[], selection: Selection): FieldErrors {
  const errors: FieldErrors = {};
  const chosen = rooms.filter((room) => selection[room.id]);
  if (chosen.length === 0) return { rooms: ["Choose at least one room."] };
  for (const room of chosen) {
    const { adults, children } = selection[room.id];
    if (adults + children > room.maxOccupancy) {
      errors[`rooms.${room.id}`] = [
        `Room ${room.roomNumber} allows at most ${room.maxOccupancy} ${room.maxOccupancy === 1 ? "guest" : "guests"}.`,
      ];
    }
  }
  const adults = chosen.reduce((sum, room) => sum + selection[room.id].adults, 0);
  if (adults < 1) errors.rooms = ["Add at least one adult to the reservation."];
  return errors;
}

/** The POST /api/hotel-bookings body, rooms in the order they are listed. */
export function toHoldBody(hotelId: string, checkIn: string, checkOut: string, rooms: AvailableRoom[], selection: Selection) {
  return {
    hotelId,
    checkIn,
    checkOut,
    rooms: rooms
      .filter((room) => selection[room.id])
      .map((room) => ({ roomId: room.id, adults: selection[room.id].adults, children: selection[room.id].children })),
  };
}

/** Room ids from the ?rooms= parameter ("id1,id2"), kept only when that room is free. */
export function initialSelection(param: string | string[] | undefined, rooms: AvailableRoom[]): Selection {
  const wanted = (Array.isArray(param) ? param.join(",") : param ?? "")
    .split(",")
    .map((id) => id.trim())
    .filter(Boolean);
  const selection: Selection = {};
  for (const room of rooms) {
    if (wanted.includes(room.id)) selection[room.id] = { ...NEW_ROOM_GUESTS };
  }
  return selection;
}
