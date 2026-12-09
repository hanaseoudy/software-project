import {
  ageOn,
  baggageFees,
  fareTotal,
  initialPassengers,
  newPassenger,
  toHoldBody,
  typeForAge,
  validatePassengers,
  type BookingLeg,
  type PassengerInput,
} from "./booking-rules";

const LEG: BookingLeg = {
  id: "f1",
  label: "Outbound",
  flightNumber: "MS901",
  airlineName: "EgyptAir",
  from: "CAI",
  to: "DXB",
  departureTime: "2026-12-10T08:00:00.000Z",
  arrivalTime: "2026-12-10T11:00:00.000Z",
  departureTimezone: "Africa/Cairo",
  arrivalTimezone: "Asia/Dubai",
  departureDate: "2026-12-10",
  fare: 200,
  seatsRemaining: 5,
  freeBags: 1,
  maxBagWeightKg: 23,
  extraBagPrice: 40,
  maxExtraBagsPerPassenger: 2,
};

const person = (type: PassengerInput["type"], dateOfBirth: string, extra: Partial<PassengerInput> = {}): PassengerInput => ({
  ...newPassenger(type),
  firstName: "Mariam",
  lastName: "Mashoud",
  dateOfBirth,
  documentNumber: "A1234567",
  ...extra,
});
const ADULT = person("ADULT", "1990-05-20");
const TODAY = "2026-12-05";

describe("flight booking rules (FLT-19, FLT-12 b, FLT-22)", () => {
  it("starts with the party of the search, or one adult", () => {
    expect(initialPassengers("2", "1", "1").map((p) => p.type)).toEqual(["ADULT", "ADULT", "CHILD", "INFANT"]);
    expect(initialPassengers().map((p) => p.type)).toEqual(["ADULT"]);
    expect(initialPassengers("0", "x").map((p) => p.type)).toEqual(["ADULT"]);
  });

  it("FLT-12(b): adult 12+, child 2–11, infant under 2, counted on the day of the flight", () => {
    expect(ageOn("2014-12-10", "2026-12-10")).toBe(12);
    expect(ageOn("2014-12-11", "2026-12-10")).toBe(11);
    expect([typeForAge(0), typeForAge(1), typeForAge(2), typeForAge(11), typeForAge(12)]).toEqual([
      "INFANT",
      "INFANT",
      "CHILD",
      "CHILD",
      "ADULT",
    ]);
  });

  it("accepts a complete booking", () => {
    expect(validatePassengers([ADULT, person("CHILD", "2018-01-01"), person("INFANT", "2026-01-01")], [LEG], TODAY)).toEqual({});
  });

  it("asks for each name, date of birth and document number", () => {
    const errors = validatePassengers([newPassenger("ADULT")], [LEG], TODAY);
    expect(Object.keys(errors).sort()).toEqual([
      "passengers.0.dateOfBirth",
      "passengers.0.documentNumber",
      "passengers.0.firstName",
      "passengers.0.lastName",
    ]);
  });

  it("FLT-12(b): checks the type against the date of birth", () => {
    const errors = validatePassengers([ADULT, person("CHILD", "2014-12-01")], [LEG], TODAY);
    expect(errors["passengers.1.type"]).toEqual([
      "On the day of the flight (2026-12-10) this passenger is 12 years old, so they travel as an adult.",
    ]);
    expect(validatePassengers([ADULT, person("ADULT", "2025-06-01")], [LEG], TODAY)["passengers.1.type"]).toEqual([
      "On the day of the flight (2026-12-10) this passenger is 1 year old, so they travel as an infant.",
    ]);
  });

  it("refuses a date of birth in the future or that is not a real date", () => {
    expect(validatePassengers([person("ADULT", "2026-12-06")], [LEG], TODAY)["passengers.0.dateOfBirth"]).toEqual([
      "The date of birth cannot be in the future.",
    ]);
    expect(validatePassengers([person("ADULT", "1990-02-30")], [LEG], TODAY)["passengers.0.dateOfBirth"]).toBeDefined();
  });

  it("FLT-12(b): needs at least one adult and no more infants than adults", () => {
    expect(validatePassengers([person("CHILD", "2018-01-01")], [LEG], TODAY).passengers).toEqual([
      "Add at least one adult: every booking needs one.",
    ]);
    expect(validatePassengers([ADULT, person("INFANT", "2026-01-01"), person("INFANT", "2025-12-01")], [LEG], TODAY).passengers).toEqual([
      "Each infant travels on an adult's lap: add an adult or remove an infant.",
    ]);
  });

  it("FLT-22: no more seats than the cabin has left; infants take no seat", () => {
    const full = Array.from({ length: 5 }, () => ADULT);
    expect(validatePassengers([...full, person("INFANT", "2026-01-01")], [LEG], TODAY)).toEqual({});
    expect(validatePassengers([...full, ADULT], [LEG], TODAY).passengers).toEqual([
      "Only 5 seats are left in this cabin. Infants do not need a seat.",
    ]);
  });

  it("FLT-19: extra bags stay within the airline's maximum count and weight", () => {
    const errors = validatePassengers([person("ADULT", "1990-01-01", { extraBags: ["20", "30", ""] })], [LEG], TODAY);
    expect(errors["passengers.0.extraBags"]).toEqual(["The airline allows at most 2 extra bags per passenger."]);
    expect(errors["passengers.0.extraBags.1"]).toEqual(["An extra bag can weigh at most 23 kg."]);
    expect(errors["passengers.0.extraBags.2"]).toEqual(["Enter a weight greater than 0 kg."]);
    expect(errors["passengers.0.extraBags.0"]).toBeUndefined();
  });

  it("uses the stricter limits of the two flights of a round trip", () => {
    const back = { ...LEG, id: "r1", maxExtraBagsPerPassenger: 1, maxBagWeightKg: 20, seatsRemaining: 1 };
    const errors = validatePassengers([person("ADULT", "1990-01-01", { extraBags: ["21", "5"] }), ADULT], [LEG, back], TODAY);
    expect(errors["passengers.0.extraBags"]).toEqual(["The airline allows at most 1 extra bag per passenger."]);
    expect(errors["passengers.0.extraBags.0"]).toEqual(["An extra bag can weigh at most 20 kg."]);
    expect(errors.passengers).toEqual(["Only 1 seat is left in this cabin. Infants do not need a seat."]);
  });

  it("adds up fares like the backend: infants pay 10% of the fare, on every flight", () => {
    const party = [ADULT, person("CHILD", "2018-01-01"), person("INFANT", "2026-01-01")];
    expect(fareTotal([LEG], party)).toBe(420);
    expect(fareTotal([LEG, { ...LEG, fare: 150.55 }], party)).toBe(736.16);
  });

  it("FLT-19: charges each extra bag on every flight of the trip", () => {
    const party = [person("ADULT", "1990-01-01", { extraBags: ["10", "12"] }), person("ADULT", "1990-01-01", { extraBags: ["8"] })];
    expect(baggageFees([LEG], party)).toBe(120);
    expect(baggageFees([LEG, { ...LEG, extraBagPrice: 35.5 }], party)).toBe(226.5);
  });

  it("builds the POST /api/flight-bookings body with extra bags marked isExtra", () => {
    const body = toHoldBody([LEG, { ...LEG, id: "r1" }], "ECONOMY", [person("ADULT", "1990-01-01", { firstName: " Mariam ", extraBags: ["12.5"] })]);
    expect(body).toEqual({
      outboundFlightId: "f1",
      returnFlightId: "r1",
      tripType: "ROUND_TRIP",
      cabinClass: "ECONOMY",
      passengers: [
        {
          firstName: "Mariam",
          lastName: "Mashoud",
          type: "ADULT",
          dateOfBirth: "1990-01-01",
          documentType: "PASSPORT",
          documentNumber: "A1234567",
          baggage: [{ weightKg: 12.5, isExtra: true }],
        },
      ],
    });
    expect(toHoldBody([LEG], "ECONOMY", [ADULT])).not.toHaveProperty("returnFlightId");
    expect(toHoldBody([LEG], "ECONOMY", [ADULT]).tripType).toBe("ONE_WAY");
  });
});
