// HTL-1 (HTL-11, HTL-12): the /hotels search lives in the URL, so a search can be shared,
// reloaded and paged. The query keys are the backend's own (GET /api/hotels/search):
//   city, country (ids), checkIn, checkOut (YYYY-MM-DD), guests, rooms, minPrice, maxPrice,
//   minRating, sortBy (price | rating), sortOrder (asc | desc), page.
// The browser checks the same rules as the backend first (GEN-13: the backend still decides).

import type { FieldErrors } from "@/lib/api";

export interface HotelSearchValues {
  country: string;
  city: string;
  checkIn: string;
  checkOut: string;
  guests: string;
  rooms: string;
  minPrice: string;
  maxPrice: string;
  minRating: string;
  /** "" (by name), "price-asc", "price-desc", "rating-desc" or "rating-asc". */
  sort: string;
}

/** HTL-11: one hotel in the results (HotelSearchResultDto). */
export interface HotelSearchResult {
  id: string;
  name: string;
  address: string;
  city: string;
  country: string;
  starRating: number;
  image: string | null;
  averageRating: number;
  reviewCount: number;
  availableRooms: number;
  /** USD price per night of the cheapest room that is free for the stay. */
  lowestPricePerNight: number;
}

export const SORT_OPTIONS = [
  { value: "", label: "Hotel name (A to Z)" },
  { value: "price-asc", label: "Price: lowest first" },
  { value: "price-desc", label: "Price: highest first" },
  { value: "rating-desc", label: "Rating: highest first" },
  { value: "rating-asc", label: "Rating: lowest first" },
] as const;

const SEARCH_KEYS = ["city", "country", "checkIn", "checkOut", "guests", "rooms"] as const;

type Params = Record<string, string | string[] | undefined>;

const first = (value: string | string[] | undefined): string => (Array.isArray(value) ? (value[0] ?? "") : (value ?? ""));

/** The form values in a URL's search params ("" for anything missing). Rooms default to 1 (HTL-11). */
export function valuesFromParams(params: Params): HotelSearchValues {
  const sortBy = first(params.sortBy);
  const sortOrder = first(params.sortOrder) || "asc";
  const sort = sortBy === "price" || sortBy === "rating" ? `${sortBy}-${sortOrder === "desc" ? "desc" : "asc"}` : "";
  return {
    country: first(params.country),
    city: first(params.city),
    checkIn: first(params.checkIn),
    checkOut: first(params.checkOut),
    guests: first(params.guests),
    rooms: first(params.rooms) || "1",
    minPrice: first(params.minPrice),
    maxPrice: first(params.maxPrice),
    minRating: first(params.minRating),
    sort,
  };
}

/** True once the URL holds a search (any of its main fields); a bare /hotels shows only the form. */
export function hasSearch(params: Params): boolean {
  return SEARCH_KEYS.some((key) => first(params[key]) !== "");
}

/** The query string for /hotels and for GET /api/hotels/search (empty values left out). */
export function searchQuery(values: HotelSearchValues, page = 1): string {
  const query = new URLSearchParams();
  const add = (key: string, value: string) => {
    if (value.trim() !== "") query.set(key, value.trim());
  };
  add("country", values.country);
  add("city", values.city);
  add("checkIn", values.checkIn);
  add("checkOut", values.checkOut);
  add("guests", values.guests);
  add("rooms", values.rooms);
  add("minPrice", values.minPrice);
  add("maxPrice", values.maxPrice);
  add("minRating", values.minRating);
  if (values.sort) {
    const [sortBy, sortOrder] = values.sort.split("-");
    query.set("sortBy", sortBy);
    query.set("sortOrder", sortOrder);
  }
  if (page > 1) query.set("page", String(page));
  return query.toString();
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;

function isRealDay(value: string): boolean {
  if (!DAY.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

/** Today as YYYY-MM-DD in the visitor's own time zone. */
export function todayLocal(now: Date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

function isWholeAtLeastOne(value: string): boolean {
  return /^\d+$/.test(value.trim()) && Number(value) >= 1;
}

function isPrice(value: string): boolean {
  return value.trim() !== "" && Number.isFinite(Number(value)) && Number(value) >= 0;
}

/** HTL-11 and HTL-12 rules, with the backend's messages where it has one. */
export function validateSearch(values: HotelSearchValues, today: string = todayLocal()): FieldErrors {
  const errors: FieldErrors = {};
  const add = (field: string, message: string) => {
    errors[field] = [...(errors[field] ?? []), message];
  };

  if (!values.country && !values.city) add("destination", "Choose a city or a country.");

  if (!values.checkIn) add("checkIn", "Choose a check-in date.");
  else if (!isRealDay(values.checkIn)) add("checkIn", "Check-in must be a real date.");
  else if (values.checkIn < today) add("checkIn", "Check-in cannot be in the past.");

  if (!values.checkOut) add("checkOut", "Choose a check-out date.");
  else if (!isRealDay(values.checkOut)) add("checkOut", "Check-out must be a real date.");
  else if (isRealDay(values.checkIn) && values.checkOut <= values.checkIn) add("checkOut", "Check-out must be after check-in.");

  if (!isWholeAtLeastOne(values.guests)) add("guests", "Guests must be a whole number of at least 1.");
  if (!isWholeAtLeastOne(values.rooms)) add("rooms", "Rooms must be a whole number of at least 1.");

  if (values.minPrice && !isPrice(values.minPrice)) add("minPrice", "Minimum price must be a number of 0 or more.");
  if (values.maxPrice && !isPrice(values.maxPrice)) add("maxPrice", "Maximum price must be a number of 0 or more.");
  if (isPrice(values.minPrice) && isPrice(values.maxPrice) && Number(values.maxPrice) < Number(values.minPrice)) {
    add("maxPrice", "Maximum price cannot be less than the minimum price.");
  }
  return errors;
}

/** Number of nights between two YYYY-MM-DD days. */
export function nights(checkIn: string, checkOut: string): number {
  return Math.round((Date.parse(`${checkOut}T00:00:00Z`) - Date.parse(`${checkIn}T00:00:00Z`)) / 86_400_000);
}
