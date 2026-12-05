// FLT-4 / FLT-5: what GET /api/flight-bookings/:id/summary returns (FLT-21), shared by the
// flight checkout summary and pay pages, and a few small helpers to show it.

export interface SummaryAirport {
  iataCode: string;
  name?: string;
  city?: string;
  timezone: string;
}

export interface SummaryFlight {
  segment: "OUTBOUND" | "RETURN";
  flightNumber: string;
  airlineName?: string;
  departureAirport: SummaryAirport;
  arrivalAirport: SummaryAirport;
  departureTime: string;
  arrivalTime: string;
  durationMinutes: number;
}

export interface SummaryPassenger {
  firstName: string;
  lastName: string;
  type: "ADULT" | "CHILD" | "INFANT";
  dateOfBirth: string;
  documentType: "PASSPORT" | "NATIONAL_ID";
  documentNumber: string;
  baggage: { weightKg: number; isExtra: boolean }[];
  extraBags: number;
}

export interface FlightBookingSummary {
  bookingId: string;
  status: string;
  tripType: "ONE_WAY" | "ROUND_TRIP";
  cabinClass: string;
  holdExpiresAt: string | null;
  /** Pending Payment and the hold has not ended. */
  canPay: boolean;
  flights: SummaryFlight[];
  passengers: SummaryPassenger[];
  baggage: { extraBags: number; fees: number };
  pricing: { currency: string; fareTotal: number; baggageFees: number; total: number };
}

export const FLIGHT_SEARCH_HREF = "/flights";

export const PASSENGER_TYPE_LABELS: Record<string, string> = { ADULT: "Adult", CHILD: "Child", INFANT: "Infant" };
export const DOCUMENT_LABELS: Record<string, string> = { PASSPORT: "Passport", NATIONAL_ID: "National ID" };

export function plural(count: number, one: string, many = `${one}s`): string {
  return `${count} ${count === 1 ? one : many}`;
}

/** "2 h 30 min". */
export function formatMinutes(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours === 0) return `${rest} min`;
  return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`;
}

/** "10 Dec 1990" for a YYYY-MM-DD date of birth (no time zone shift). */
export function formatBirthDate(value: string): string {
  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isNaN(date.getTime())
    ? value
    : date.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
}
