// FLT-3 (FLT-19, FLT-12 b, FLT-22): the rules of the flight booking form, kept apart from the UI
// so they can be tested on their own. They follow POST /api/flight-bookings
// (HoldFlightBookingDto + FlightBookingsService.createHold + utils/baggage-fees.ts); the backend
// stays the authority (GEN-13). FLT-12(b): the passenger type must match the age on the outbound
// flight's local departure date; the backend checks the same rule (utils/birth-date.ts).

import type { FieldErrors } from "@/lib/api";

export type PassengerType = "ADULT" | "CHILD" | "INFANT";
export type DocumentType = "PASSPORT" | "NATIONAL_ID";

export const PASSENGER_TYPES: { value: PassengerType; label: string }[] = [
  { value: "ADULT", label: "Adult (12 or older)" },
  { value: "CHILD", label: "Child (2 to 11)" },
  { value: "INFANT", label: "Infant (under 2, no seat)" },
];

export const DOCUMENT_TYPES: { value: DocumentType; label: string }[] = [
  { value: "PASSPORT", label: "Passport" },
  { value: "NATIONAL_ID", label: "National ID" },
];

/** One flight of the booking, with what the form needs from GET /api/flights/:id. */
export interface BookingLeg {
  id: string;
  /** "Outbound" or "Return". */
  label: string;
  flightNumber: string;
  airlineName: string;
  from: string;
  to: string;
  departureTime: string;
  arrivalTime: string;
  departureTimezone: string;
  arrivalTimezone: string;
  /** The local date at the departure airport (YYYY-MM-DD): ages are counted on this day. */
  departureDate: string;
  /** USD fare per adult or child in the chosen cabin; an infant pays 10%. */
  fare: number;
  seatsRemaining: number;
  /** FLT-04 free allowance of the cabin. */
  freeBags: number;
  /** FLT-08: the most an extra bag may weigh (the cabin's bag limit). */
  maxBagWeightKg: number;
  /** FLT-08 airline baggage policy. */
  extraBagPrice: number;
  maxExtraBagsPerPassenger: number;
}

export interface PassengerInput {
  type: PassengerType;
  firstName: string;
  lastName: string;
  dateOfBirth: string;
  documentType: DocumentType;
  documentNumber: string;
  /** One weight (kg, as typed) per extra bag. */
  extraBags: string[];
}

export const INFANT_FARE_RATIO = 0.1;

export function newPassenger(type: PassengerType): PassengerInput {
  return { type, firstName: "", lastName: "", dateOfBirth: "", documentType: "PASSPORT", documentNumber: "", extraBags: [] };
}

const count = (value: string | undefined, min: number, fallback: number) => {
  const n = Number(value);
  return Number.isInteger(n) && n >= min && n <= 9 ? n : fallback;
};

/** The passengers to start with: the party of the search (?adults&children&infants), else one adult. */
export function initialPassengers(adults?: string, children?: string, infants?: string): PassengerInput[] {
  return [
    ...Array.from({ length: count(adults, 1, 1) }, () => newPassenger("ADULT")),
    ...Array.from({ length: count(children, 0, 0) }, () => newPassenger("CHILD")),
    ...Array.from({ length: count(infants, 0, 0) }, () => newPassenger("INFANT")),
  ];
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;

export function isRealDay(value: string): boolean {
  if (!DAY.test(value)) return false;
  const [y, m, d] = value.split("-").map(Number);
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
}

/** Whole years between a date of birth and a day (both YYYY-MM-DD). */
export function ageOn(dateOfBirth: string, day: string): number {
  const [by, bm, bd] = dateOfBirth.split("-").map(Number);
  const [y, m, d] = day.split("-").map(Number);
  return y - by - (m < bm || (m === bm && d < bd) ? 1 : 0);
}

/** FLT-12(b): adult 12+, child 2–11, infant under 2. */
export function typeForAge(age: number): PassengerType {
  if (age < 2) return "INFANT";
  return age < 12 ? "CHILD" : "ADULT";
}

const TYPE_WORD: Record<PassengerType, string> = { ADULT: "an adult", CHILD: "a child", INFANT: "an infant" };

export const seatsTaken = (passengers: PassengerInput[]) => passengers.filter((p) => p.type !== "INFANT").length;

/** Today as YYYY-MM-DD in UTC, as the backend compares a date of birth. */
export function todayUtc(now: Date = new Date()): string {
  return now.toISOString().slice(0, 10);
}

/** The strictest limits when the two flights of a round trip differ. */
export function baggageLimits(legs: BookingLeg[]) {
  return {
    maxExtraBags: Math.min(...legs.map((leg) => leg.maxExtraBagsPerPassenger)),
    maxBagWeightKg: Math.min(...legs.map((leg) => leg.maxBagWeightKg)),
    /** Each leg charges its own extra bag price (FLT-19). */
    pricePerExtraBag: legs.reduce((sum, leg) => sum + leg.extraBagPrice, 0),
  };
}

/**
 * Errors keyed "passengers.<i>.<field>" for one passenger and "passengers" for the booking:
 * names, date of birth (real, not future, matching the type on the departure date), document
 * number, extra bags (count and weight within the airline's limits), at least one adult, no
 * more infants than adults, and no more seats than the cabin has left.
 */
export function validatePassengers(passengers: PassengerInput[], legs: BookingLeg[], today: string = todayUtc()): FieldErrors {
  const errors: FieldErrors = {};
  const add = (field: string, message: string) => {
    errors[field] = [...(errors[field] ?? []), message];
  };
  const travelDay = legs[0].departureDate;
  const limits = baggageLimits(legs);

  passengers.forEach((p, i) => {
    const key = (field: string) => `passengers.${i}.${field}`;
    if (!p.firstName.trim()) add(key("firstName"), "Enter the first name as it is on the passport or ID.");
    if (!p.lastName.trim()) add(key("lastName"), "Enter the last name as it is on the passport or ID.");

    if (!p.dateOfBirth) add(key("dateOfBirth"), "Enter the date of birth.");
    else if (!isRealDay(p.dateOfBirth)) add(key("dateOfBirth"), "The date of birth must be a real date.");
    else if (p.dateOfBirth > today) add(key("dateOfBirth"), "The date of birth cannot be in the future.");
    else {
      const age = ageOn(p.dateOfBirth, travelDay);
      const expected = typeForAge(age);
      if (expected !== p.type) {
        add(
          key("type"),
          `On the day of the flight (${travelDay}) this passenger is ${age < 0 ? "not born yet" : `${age} ${age === 1 ? "year" : "years"} old`}, so they travel as ${TYPE_WORD[expected]}.`,
        );
      }
    }

    if (!p.documentNumber.trim()) add(key("documentNumber"), "Enter the passport or ID number.");

    if (p.extraBags.length > limits.maxExtraBags) {
      add(key("extraBags"), `The airline allows at most ${limits.maxExtraBags} extra ${limits.maxExtraBags === 1 ? "bag" : "bags"} per passenger.`);
    }
    p.extraBags.forEach((weight, b) => {
      const kg = Number(weight);
      if (weight.trim() === "" || !Number.isFinite(kg) || kg <= 0) add(key(`extraBags.${b}`), "Enter a weight greater than 0 kg.");
      else if (kg > limits.maxBagWeightKg) add(key(`extraBags.${b}`), `An extra bag can weigh at most ${limits.maxBagWeightKg} kg.`);
    });
  });

  const adults = passengers.filter((p) => p.type === "ADULT").length;
  const infants = passengers.filter((p) => p.type === "INFANT").length;
  const seatsLeft = Math.min(...legs.map((leg) => leg.seatsRemaining));
  if (adults < 1) add("passengers", "Add at least one adult: every booking needs one.");
  if (infants > adults) add("passengers", "Each infant travels on an adult's lap: add an adult or remove an infant.");
  if (seatsTaken(passengers) > seatsLeft) {
    add("passengers", `Only ${seatsLeft} ${seatsLeft === 1 ? "seat is" : "seats are"} left in this cabin. Infants do not need a seat.`);
  }
  return errors;
}

/** Seat fares, as createHold adds them up: per flight, fare × seats + 10% of the fare per infant. */
export function fareTotal(legs: BookingLeg[], passengers: PassengerInput[]): number {
  const seats = seatsTaken(passengers);
  const infants = passengers.length - seats;
  const total = legs.reduce((sum, leg) => sum + leg.fare * seats + leg.fare * INFANT_FARE_RATIO * infants, 0);
  return Math.round(total * 100) / 100;
}

/** FLT-19: extra bags × the airline's price per extra bag, on every flight of the trip. */
export function baggageFees(legs: BookingLeg[], passengers: PassengerInput[]): number {
  const bags = passengers.reduce((sum, p) => sum + p.extraBags.length, 0);
  return Math.round(bags * baggageLimits(legs).pricePerExtraBag * 100) / 100;
}

/** The POST /api/flight-bookings body. Extra bags are sent as baggage marked isExtra. */
export function toHoldBody(legs: BookingLeg[], cabinClass: string, passengers: PassengerInput[]) {
  return {
    outboundFlightId: legs[0].id,
    ...(legs[1] ? { returnFlightId: legs[1].id } : {}),
    tripType: legs[1] ? "ROUND_TRIP" : "ONE_WAY",
    cabinClass,
    passengers: passengers.map((p) => ({
      firstName: p.firstName.trim(),
      lastName: p.lastName.trim(),
      type: p.type,
      dateOfBirth: p.dateOfBirth,
      documentType: p.documentType,
      documentNumber: p.documentNumber.trim(),
      baggage: p.extraBags.map((weight) => ({ weightKg: Number(weight), isExtra: true })),
    })),
  };
}
