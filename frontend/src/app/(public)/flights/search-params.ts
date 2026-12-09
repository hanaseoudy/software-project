// FLT-1 (FLT-11, FLT-12 a/c, FLT-15): the /flights search lives in the URL, so a search can be
// shared, reloaded and paged. The query keys are the backend's own (GET /api/flights/search):
//   departureAirport, arrivalAirport (IATA codes), departureDate, returnDate (YYYY-MM-DD, the
//   local date at the departure airport), adults, children, infants, cabinClass, minPrice,
//   maxPrice, sortBy (price | duration | departureTime), sortOrder (asc | desc).
// page and returnPage (GEN-05) page the outbound and return lists; the backend returns one page
// of 10 of each. The page adds out + cabin (the outbound flight already chosen on a round
// trip). The browser checks the backend's rules first; the backend still decides (GEN-13).

import type { FieldErrors, Paginated } from "@/lib/api";

export interface FlightSearchValues {
  departureAirport: string;
  arrivalAirport: string;
  departureDate: string;
  /** "" on a one-way trip. */
  returnDate: string;
  adults: string;
  children: string;
  infants: string;
  /** "" for any cabin. */
  cabinClass: string;
  minPrice: string;
  maxPrice: string;
  /** "departureTime-asc" (default), "departureTime-desc", "price-asc", "price-desc", "duration-asc" or "duration-desc". */
  sort: string;
}

export interface FlightSearchAirport {
  iataCode: string;
  name?: string;
  city?: string;
  timezone: string;
}

/** One cabin of a found flight: only cabins with enough free seats for the party are listed. */
export interface FlightSearchCabin {
  cabinId: string;
  cabinClass: string;
  seatsRemaining: number;
  /** USD fare per adult or child (an infant pays 10%). */
  fare: number;
  /** USD price of this flight for the whole party. */
  totalPrice: number;
}

/** One flight of GET /api/flights/search. */
export interface FlightSearchFlight {
  _id: string;
  flightNumber: string;
  airline?: { name?: string; code?: string } | null;
  departureAirport: FlightSearchAirport;
  arrivalAirport: FlightSearchAirport;
  departureTime: string;
  arrivalTime: string;
  durationMinutes?: number;
  cabins: FlightSearchCabin[];
}

/**
 * GET /api/flights/search with page (and returnPage): each list is one page of 10 (GEN-05).
 * `return` only on a round trip.
 */
export interface FlightSearchResponse {
  outbound: Paginated<FlightSearchFlight>;
  return?: Paginated<FlightSearchFlight>;
}

/** Round trip: the outbound flight and cabin already chosen (it may be on another page). */
export interface ChosenOutbound {
  flightId: string;
  flightNumber: string;
  arrivalTime: string;
  cabinClass: string;
}

export const CABIN_CLASSES = [
  { value: "ECONOMY", label: "Economy" },
  { value: "PREMIUM_ECONOMY", label: "Premium Economy" },
  { value: "BUSINESS", label: "Business" },
  { value: "FIRST", label: "First" },
] as const;

export function cabinLabel(cabinClass: string): string {
  return CABIN_CLASSES.find((cabin) => cabin.value === cabinClass)?.label ?? cabinClass;
}

export const DEFAULT_SORT = "departureTime-asc";

export const SORT_OPTIONS = [
  { value: "departureTime-asc", label: "Departure: earliest first" },
  { value: "departureTime-desc", label: "Departure: latest first" },
  { value: "price-asc", label: "Price: lowest first" },
  { value: "price-desc", label: "Price: highest first" },
  { value: "duration-asc", label: "Duration: shortest first" },
  { value: "duration-desc", label: "Duration: longest first" },
] as const;

const SORT_BY = ["departureTime", "price", "duration"];

type Params = Record<string, string | string[] | undefined>;

export const first = (value: string | string[] | undefined): string =>
  Array.isArray(value) ? (value[0] ?? "") : (value ?? "");

/** The form values in a URL's search params ("" for anything missing). One adult by default. */
export function valuesFromParams(params: Params): FlightSearchValues {
  const sortBy = first(params.sortBy);
  const sortOrder = first(params.sortOrder) === "desc" ? "desc" : "asc";
  return {
    departureAirport: first(params.departureAirport).toUpperCase(),
    arrivalAirport: first(params.arrivalAirport).toUpperCase(),
    departureDate: first(params.departureDate),
    returnDate: first(params.returnDate),
    adults: first(params.adults) || "1",
    children: first(params.children) || "0",
    infants: first(params.infants) || "0",
    cabinClass: first(params.cabinClass),
    minPrice: first(params.minPrice),
    maxPrice: first(params.maxPrice),
    sort: SORT_BY.includes(sortBy) ? `${sortBy}-${sortOrder}` : DEFAULT_SORT,
  };
}

/** True once the URL holds a search; a bare /flights shows only the form. */
export function hasSearch(params: Params): boolean {
  return ["departureAirport", "arrivalAirport", "departureDate"].some((key) => first(params[key]) !== "");
}

export interface ResultPages {
  page?: number;
  returnPage?: number;
  /** Round trip: the chosen outbound flight and its cabin. */
  out?: string;
  cabin?: string;
}

/** The query string for GET /api/flights/search (empty values left out). */
export function searchQuery(values: FlightSearchValues): string {
  const query = new URLSearchParams();
  const add = (key: string, value: string) => {
    if (value.trim() !== "") query.set(key, value.trim());
  };
  add("departureAirport", values.departureAirport);
  add("arrivalAirport", values.arrivalAirport);
  add("departureDate", values.departureDate);
  add("returnDate", values.returnDate);
  add("adults", values.adults);
  add("children", values.children);
  add("infants", values.infants);
  add("cabinClass", values.cabinClass);
  add("minPrice", values.minPrice);
  add("maxPrice", values.maxPrice);
  const [sortBy, sortOrder] = (values.sort || DEFAULT_SORT).split("-");
  query.set("sortBy", sortBy);
  query.set("sortOrder", sortOrder);
  return query.toString();
}

/**
 * The GET /api/flights/search query with the pages (GEN-05). Sending page makes the backend
 * return each list as one page of 10; returnPage is the page of the return list.
 */
export function backendQuery(values: FlightSearchValues, pages: Pick<ResultPages, "page" | "returnPage"> = {}): string {
  const query = new URLSearchParams(searchQuery(values));
  query.set("page", String(pages.page ?? 1));
  if (values.returnDate) query.set("returnPage", String(pages.returnPage ?? 1));
  return query.toString();
}

/** A /flights URL for the same search, with the pages and round-trip choice given. */
export function resultsHref(values: FlightSearchValues, pages: ResultPages = {}): string {
  const query = new URLSearchParams(searchQuery(values));
  if (pages.page && pages.page > 1) query.set("page", String(pages.page));
  if (pages.returnPage && pages.returnPage > 1) query.set("returnPage", String(pages.returnPage));
  if (pages.out) query.set("out", pages.out);
  if (pages.cabin) query.set("cabin", pages.cabin);
  return `/flights?${query}`;
}

/** The booking page (FLT-3) for the chosen flight(s), cabin and party. */
export function bookingHref(
  values: Pick<FlightSearchValues, "adults" | "children" | "infants">,
  flightId: string,
  cabinClass: string,
  returnFlightId?: string,
): string {
  const query = new URLSearchParams({ flight: flightId, cabin: cabinClass });
  if (returnFlightId) query.set("return", returnFlightId);
  query.set("adults", values.adults);
  query.set("children", values.children);
  query.set("infants", values.infants);
  return `/flights/book?${query}`;
}


const DAY = /^\d{4}-\d{2}-\d{2}$/;

export function isRealDay(value: string): boolean {
  if (!DAY.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

/** Today as YYYY-MM-DD in the visitor's own time zone. */
export function todayLocal(now: Date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

const whole = (value: string, min: number, max: number) =>
  /^\d+$/.test(value.trim()) && Number(value) >= min && Number(value) <= max;

const isPrice = (value: string) => value.trim() !== "" && Number.isFinite(Number(value)) && Number(value) >= 0;

/**
 * FLT-11, FLT-12 and FLT-15 rules, as the backend checks them (SearchFlightsDto and
 * FlightsService.search): airports from the list, a departure date, a return date not before
 * it, 1–9 adults, 0–9 children and infants, no more infants than adults, min price ≤ max price.
 */
export function validateSearch(values: FlightSearchValues, roundTrip: boolean, today: string = todayLocal()): FieldErrors {
  const errors: FieldErrors = {};
  const add = (field: string, message: string) => {
    errors[field] = [...(errors[field] ?? []), message];
  };

  if (!values.departureAirport) add("departureAirport", "Choose the airport you fly from.");
  if (!values.arrivalAirport) add("arrivalAirport", "Choose the airport you fly to.");
  else if (values.arrivalAirport === values.departureAirport) add("arrivalAirport", "Choose a different airport from the one you fly from.");

  if (!values.departureDate) add("departureDate", "Choose a departure date.");
  else if (!isRealDay(values.departureDate)) add("departureDate", "Departure must be a real date.");
  else if (values.departureDate < today) add("departureDate", "Departure cannot be in the past.");

  if (roundTrip) {
    if (!values.returnDate) add("returnDate", "Choose a return date, or switch to one way.");
    else if (!isRealDay(values.returnDate)) add("returnDate", "Return must be a real date.");
    else if (isRealDay(values.departureDate) && values.returnDate < values.departureDate) {
      add("returnDate", "Return cannot be before departure.");
    }
  }

  if (!whole(values.adults, 1, 9)) add("adults", "Adults must be a whole number from 1 to 9.");
  if (!whole(values.children, 0, 9)) add("children", "Children must be a whole number from 0 to 9.");
  if (!whole(values.infants, 0, 9)) add("infants", "Infants must be a whole number from 0 to 9.");
  else if (whole(values.adults, 1, 9) && Number(values.infants) > Number(values.adults)) {
    add("infants", "Each infant needs an adult: there cannot be more infants than adults.");
  }

  if (values.minPrice && !isPrice(values.minPrice)) add("minPrice", "Minimum price must be a number of 0 or more.");
  if (values.maxPrice && !isPrice(values.maxPrice)) add("maxPrice", "Maximum price must be a number of 0 or more.");
  if (isPrice(values.minPrice) && isPrice(values.maxPrice) && Number(values.minPrice) > Number(values.maxPrice)) {
    add("maxPrice", "Maximum price cannot be less than the minimum price.");
  }
  return errors;
}

/** "2 h 30 min" from the stored duration, or from the two UTC instants. */
export function formatDuration(flight: Pick<FlightSearchFlight, "durationMinutes" | "departureTime" | "arrivalTime">): string {
  const minutes =
    flight.durationMinutes ?? Math.round((Date.parse(flight.arrivalTime) - Date.parse(flight.departureTime)) / 60_000);
  if (!Number.isFinite(minutes) || minutes < 0) return "—";
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours === 0) return `${rest} min`;
  return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`;
}

export function partyText(values: Pick<FlightSearchValues, "adults" | "children" | "infants">): string {
  const part = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;
  const parts = [part(Number(values.adults), "adult", "adults")];
  if (Number(values.children) > 0) parts.push(part(Number(values.children), "child", "children"));
  if (Number(values.infants) > 0) parts.push(part(Number(values.infants), "infant", "infants"));
  return parts.join(", ");
}
