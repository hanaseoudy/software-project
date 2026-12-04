// HTL-2 (HTL-02, HTL-15, HTL-24): the shapes of
//   GET /api/hotels/:id                       (HotelDetailsResponseDto)
//   GET /api/hotels/:id/rooms/available       (AvailableRoomsPageDto, 10 per page, GEN-05)
//   GET /api/hotels/:id/reviews?page=         (HotelReviewsPageDto, newest first, 10 per page)
// and the helpers that build this page's URLs and the booking link.

import type { FieldErrors } from "@/lib/api";

import { todayLocal } from "../search-params";

export interface CancellationTier {
  daysBeforeCheckIn: number;
  refundPercentage: number;
}

export interface HotelDetails {
  id: string;
  name: string;
  description: string;
  address: string;
  cityName: string;
  countryName: string;
  starRating: number;
  amenities: string[];
  images: string[];
  checkInTime: string;
  checkOutTime: string;
  cancellationTiers: CancellationTier[];
  averageRating: number;
  reviewCount: number;
}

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

export interface AvailableRoomsPage {
  items: AvailableRoom[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

export interface HotelReview {
  id: string;
  reviewer: { id: string | null; name: string };
  rating: number;
  comment: string | null;
  createdAt: string;
  reply: { text: string; repliedAt: string } | null;
}

export interface HotelReviewsPage {
  hotelId: string;
  averageRating: number;
  ratingsCount: number;
  items: HotelReview[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

export interface Stay {
  checkIn: string;
  checkOut: string;
}

type Params = Record<string, string | string[] | undefined>;

const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

/** The stay dates in the URL (empty strings when missing). */
export function stayFromParams(params: Params): Stay {
  return { checkIn: first(params.checkIn)?.trim() ?? "", checkOut: first(params.checkOut)?.trim() ?? "" };
}

/** The room ids in ?rooms=a,b (kept so a choice survives a page change). */
export function roomsFromParams(params: Params): string[] {
  const raw = first(params.rooms) ?? "";
  return [...new Set(raw.split(",").map((id) => id.trim()).filter(Boolean))];
}

/** HTL-15: the stay must start today or later and end after it starts. */
export function validateStay(stay: Stay, today: string = todayLocal()): FieldErrors {
  const errors: FieldErrors = {};
  const isDay = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(new Date(`${value}T00:00:00Z`).getTime());
  if (!isDay(stay.checkIn)) errors.checkIn = ["Choose a check-in date."];
  else if (stay.checkIn < today) errors.checkIn = ["Check-in cannot be in the past."];
  if (!isDay(stay.checkOut)) errors.checkOut = ["Choose a check-out date."];
  else if (!errors.checkIn && stay.checkOut <= stay.checkIn) errors.checkOut = ["Check-out must be after check-in."];
  return errors;
}

export interface PageState {
  stay: Stay;
  roomsPage: number;
  reviewsPage: number;
  selected: string[];
}

/** This page's URL for a state. Page 1 and empty values are left out. */
export function detailsHref(hotelId: string, state: Partial<PageState>): string {
  const query = new URLSearchParams();
  if (state.stay?.checkIn && state.stay.checkOut) {
    query.set("checkIn", state.stay.checkIn);
    query.set("checkOut", state.stay.checkOut);
  }
  if (state.selected?.length) query.set("rooms", state.selected.join(","));
  if (state.roomsPage && state.roomsPage > 1) query.set("roomsPage", String(state.roomsPage));
  if (state.reviewsPage && state.reviewsPage > 1) query.set("reviewsPage", String(state.reviewsPage));
  const text = query.toString();
  return `/hotels/${encodeURIComponent(hotelId)}${text ? `?${text}` : ""}`;
}

export function availableRoomsPath(hotelId: string, stay: Stay, page: number): string {
  const query = new URLSearchParams({ checkIn: stay.checkIn, checkOut: stay.checkOut, page: String(page) });
  return `/hotels/${encodeURIComponent(hotelId)}/rooms/available?${query.toString()}`;
}

export function reviewsPath(hotelId: string, page: number): string {
  return `/hotels/${encodeURIComponent(hotelId)}/reviews?page=${page}`;
}

/** The booking page (HTL-3) with the stay and the chosen rooms already filled in. */
export function bookHref(hotelId: string, stay: Stay, roomIds: string[]): string {
  const query = new URLSearchParams({ checkIn: stay.checkIn, checkOut: stay.checkOut, rooms: roomIds.join(",") });
  return `/hotels/${encodeURIComponent(hotelId)}/book?${query.toString()}`;
}

/** ACC-10: a guest who presses Book logs in and comes back to the booking page. */
export function loginToBookHref(hotelId: string, stay: Stay, roomIds: string[]): string {
  return `/login?${new URLSearchParams({ returnTo: bookHref(hotelId, stay, roomIds) }).toString()}`;
}

export function formatReviewDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
}

/** "Free until 7 days before check-in" style lines for the cancellation policy (HTL-10). */
export function describeTiers(tiers: CancellationTier[]): string[] {
  return [...tiers]
    .sort((a, b) => b.daysBeforeCheckIn - a.daysBeforeCheckIn)
    .map((tier) => {
      const when =
        tier.daysBeforeCheckIn === 0
          ? "On the day of check-in or later"
          : tier.daysBeforeCheckIn === 1
            ? "1 or more days before check-in"
            : `${tier.daysBeforeCheckIn} or more days before check-in`;
      return `${when}: ${tier.refundPercentage}% refund`;
    });
}
