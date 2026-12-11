import {
  DEFAULT_SORT,
  first,
  isRealDay,
  type FlightSearchResponse,
  type FlightSearchValues,
  type ResultPages,
  valuesFromParams,
  validateSearch,
} from "@/app/(public)/flights/search-params";
import type { FieldErrors } from "@/lib/api";

export type ItineraryTripType = "ONE_WAY" | "ROUND_TRIP";
export interface ItineraryFlightValues extends FlightSearchValues { tripType: ItineraryTripType }
type Params = Record<string, string | string[] | undefined>;

export function itineraryValuesFromParams(params: Params, defaults?: { departureDate: string; returnDate: string }): ItineraryFlightValues {
  const values = valuesFromParams(params);
  const tripType = first(params.tripType) === "ROUND_TRIP" ? "ROUND_TRIP" : "ONE_WAY";
  return {
    ...values,
    departureAirport: values.departureAirport,
    departureDate: values.departureDate || defaults?.departureDate || "",
    returnDate: tripType === "ROUND_TRIP" ? (values.returnDate || defaults?.returnDate || "") : "",
    tripType,
  };
}

export function itineraryPagesFromParams(params: Params): Pick<ResultPages, "page" | "returnPage" | "out" | "cabin"> {
  const number = (key: string) => { const parsed = Number(first(params[key])); return Number.isInteger(parsed) && parsed > 0 ? parsed : 1; };
  return { page: number("outboundPage"), returnPage: number("returnPage"), out: first(params.out), cabin: first(params.cabin) };
}

export function itineraryFlightQuery(values: ItineraryFlightValues, pages: Pick<ResultPages, "page" | "returnPage"> = {}): string {
  const query = new URLSearchParams();
  const add = (key: string, value: string) => { if (value.trim()) query.set(key, value.trim()); };
  add("departureAirport", values.departureAirport);
  query.set("tripType", values.tripType);
  add("departureDate", values.departureDate);
  if (values.tripType === "ROUND_TRIP") add("returnDate", values.returnDate);
  add("adults", values.adults); add("children", values.children); add("infants", values.infants);
  add("cabinClass", values.cabinClass); add("minPrice", values.minPrice); add("maxPrice", values.maxPrice);
  const [sortBy, sortOrder] = (values.sort || DEFAULT_SORT).split("-");
  query.set("sortBy", sortBy); query.set("sortOrder", sortOrder);
  query.set("outboundPage", String(pages.page ?? 1));
  if (values.tripType === "ROUND_TRIP") query.set("returnPage", String(pages.returnPage ?? 1));
  return query.toString();
}

export function itineraryResultsHref(id: string, values: ItineraryFlightValues, pages: ResultPages = {}): string {
  const query = new URLSearchParams(itineraryFlightQuery(values, pages));
  if (pages.out) query.set("out", pages.out);
  if (pages.cabin) query.set("cabin", pages.cabin);
  return `/itineraries/${encodeURIComponent(id)}/flights?${query}`;
}

export function sharedFlightValues(values: ItineraryFlightValues, destination: string): FlightSearchValues {
  return { ...values, arrivalAirport: destination };
}

export function itineraryValidation(values: ItineraryFlightValues): FieldErrors {
  const errors = validateSearch({ ...values, arrivalAirport: values.departureAirport === "__itinerary__" ? "DESTINATION" : "__itinerary__" }, values.tripType === "ROUND_TRIP");
  delete errors.arrivalAirport;
  return errors;
}

export function isValidItineraryFlightResponse(value: unknown): value is FlightSearchResponse {
  return Boolean(value && typeof value === "object" && "outbound" in value);
}

export { isRealDay };
