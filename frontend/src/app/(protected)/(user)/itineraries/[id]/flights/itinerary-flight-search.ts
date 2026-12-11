import {
  DEFAULT_SORT,
  first,
  isRealDay,
  type FlightSearchValues,
  type ResultPages,
  valuesFromParams,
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

const whole = (value: string, min: number, max: number) => /^\d+$/.test(value.trim()) && Number(value) >= min && Number(value) <= max;
const isPrice = (value: string) => value.trim() !== "" && Number.isFinite(Number(value)) && Number(value) >= 0;

/**
 * The same rules as GET /itineraries/:id/flights (ItineraryFlightSearchQueryDto and the flight search
 * it calls). There is no arrival airport (the backend picks the first-day city's airports) and no
 * past-date rule, because the backend has none for this search.
 */
export function itineraryValidation(values: ItineraryFlightValues): FieldErrors {
  const errors: FieldErrors = {};
  const add = (field: string, message: string) => { errors[field] = [...(errors[field] ?? []), message]; };
  if (!values.departureAirport) add("departureAirport", "Choose the airport you fly from.");
  if (values.departureDate && !isRealDay(values.departureDate)) add("departureDate", "Outbound must be a real date.");
  if (values.tripType === "ROUND_TRIP") {
    if (values.returnDate && !isRealDay(values.returnDate)) add("returnDate", "Return must be a real date.");
    else if (values.returnDate && isRealDay(values.departureDate) && values.returnDate < values.departureDate) add("returnDate", "Return cannot be before the outbound date.");
  }
  if (!whole(values.adults, 1, 9)) add("adults", "Adults must be a whole number from 1 to 9.");
  if (!whole(values.children, 0, 9)) add("children", "Children must be a whole number from 0 to 9.");
  if (!whole(values.infants, 0, 9)) add("infants", "Infants must be a whole number from 0 to 9.");
  else if (whole(values.adults, 1, 9) && Number(values.infants) > Number(values.adults)) add("infants", "Each infant needs an adult: there cannot be more infants than adults.");
  if (values.minPrice && !isPrice(values.minPrice)) add("minPrice", "Minimum price must be a number of 0 or more.");
  if (values.maxPrice && !isPrice(values.maxPrice)) add("maxPrice", "Maximum price must be a number of 0 or more.");
  if (isPrice(values.minPrice) && isPrice(values.maxPrice) && Number(values.minPrice) > Number(values.maxPrice)) add("maxPrice", "Maximum price cannot be less than the minimum price.");
  return errors;
}
