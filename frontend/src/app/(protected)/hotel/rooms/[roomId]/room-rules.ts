// HTL-13 (HTL-04, HTL-05, HTL-06): the checks of the edit room page, kept apart from the
// UI so they can be tested on their own. They mirror UpdateRoomDto,
// CreateRoomAvailabilityDto / UpdateRoomAvailabilityDto and CreateRoomBlockDto; the
// backend stays the authority (GEN-13) and also checks reservations (409).

import type { FieldErrors } from "@/lib/api";

export const BEDS_MAX = 50;
export const OCCUPANCY_MAX = 100;
export const BLOCK_REASON_MAX_LENGTH = 200;

/** One date range of a room, as GET /api/hotels/:id/rooms returns it. */
export interface DateRange {
  id: string;
  roomId?: string;
  hotelId?: string;
  type?: string;
  startDate: string;
  endDate: string;
  /** HTL-06: only on blocks; an empty string when no reason was given. */
  reason?: string;
}

/** One room of GET /api/hotels/:id/rooms (HotelRoomListItemDto). */
export interface HotelRoom {
  id: string;
  hotelId: string;
  roomNumber: string;
  type: string;
  beds: number;
  maxOccupancy: number;
  pricePerNight: number;
  currency: string;
  isActive: boolean;
  availabilityRanges: DateRange[];
  blocks: DateRange[];
}

export interface RoomDetailsValues {
  beds: string;
  maxOccupancy: string;
  pricePerNight: string;
}

const WHOLE = /^\d+$/;
const PRICE = /^\d+(\.\d{1,2})?$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

function isRealDay(value: string) {
  if (!DAY.test(value)) return false;
  const time = Date.parse(`${value}T00:00:00Z`);
  return !Number.isNaN(time) && new Date(time).toISOString().slice(0, 10) === value;
}

function wholeNumber(raw: string, label: string, max: number): string[] | undefined {
  const value = raw.trim();
  if (!value) return [`Enter the ${label.toLowerCase()}.`];
  if (!WHOLE.test(value)) return [`${label} must be a whole number.`];
  const n = Number(value);
  if (n < 1) return [`${label} must be at least 1.`];
  if (n > max) return [`${label} can be at most ${max}.`];
  return undefined;
}

export function detailsFromRoom(room: HotelRoom): RoomDetailsValues {
  return { beds: String(room.beds), maxOccupancy: String(room.maxOccupancy), pricePerNight: room.pricePerNight.toFixed(2) };
}

/** HTL-05: beds 1–50, guests 1–100, price above 0 with at most 2 decimals. */
export function validateDetails(values: RoomDetailsValues): FieldErrors {
  const errors: FieldErrors = {};
  const beds = wholeNumber(values.beds, "Beds", BEDS_MAX);
  if (beds) errors.beds = beds;
  const guests = wholeNumber(values.maxOccupancy, "Maximum guests", OCCUPANCY_MAX);
  if (guests) errors.maxOccupancy = guests;
  const price = values.pricePerNight.trim();
  if (!price) errors.pricePerNight = ["Enter the price per night."];
  else if (!PRICE.test(price)) errors.pricePerNight = ["Enter a price such as 120 or 120.50 (at most 2 decimals)."];
  else if (Number(price) <= 0) errors.pricePerNight = ["The price per night must be more than 0."];
  return errors;
}

/** The PATCH /api/hotels/:id/rooms/:roomId body: only the fields that changed. */
export function detailsPatch(room: HotelRoom, values: RoomDetailsValues) {
  const patch: { beds?: number; maxOccupancy?: number; pricePerNight?: number } = {};
  if (Number(values.beds) !== room.beds) patch.beds = Number(values.beds);
  if (Number(values.maxOccupancy) !== room.maxOccupancy) patch.maxOccupancy = Number(values.maxOccupancy);
  if (Number(values.pricePerNight) !== room.pricePerNight) patch.pricePerNight = Number(values.pricePerNight);
  return patch;
}

/** Both days given and real, end on or after start (both days are included). */
export function validateDates(startDate: string, endDate: string): FieldErrors {
  const errors: FieldErrors = {};
  if (!isRealDay(startDate)) errors.startDate = ["Choose the first day."];
  if (!isRealDay(endDate)) errors.endDate = ["Choose the last day."];
  if (!errors.startDate && !errors.endDate && endDate < startDate) {
    errors.endDate = ["The last day must be on or after the first day."];
  }
  return errors;
}

/**
 * HTL-04: a bookable range must not overlap the room's other bookable ranges (both days
 * included). `ignoreId` skips the range being edited.
 */
export function validateBookableRange(
  startDate: string,
  endDate: string,
  ranges: DateRange[],
  ignoreId?: string,
): FieldErrors {
  const errors = validateDates(startDate, endDate);
  if (Object.keys(errors).length > 0) return errors;
  const clash = ranges.find((range) => range.id !== ignoreId && range.startDate <= endDate && range.endDate >= startDate);
  return clash ? { startDate: [`These dates overlap the range ${clash.startDate} to ${clash.endDate}.`] } : {};
}

/** HTL-06: a block needs real dates; the optional reason has at most 200 characters. */
export function validateBlock(startDate: string, endDate: string, reason: string): FieldErrors {
  const errors = validateDates(startDate, endDate);
  if (reason.trim().length > BLOCK_REASON_MAX_LENGTH) {
    errors.reason = [`Use at most ${BLOCK_REASON_MAX_LENGTH} characters.`];
  }
  return errors;
}

export function sortRanges(ranges: DateRange[]): DateRange[] {
  return [...ranges].sort((a, b) => a.startDate.localeCompare(b.startDate));
}
