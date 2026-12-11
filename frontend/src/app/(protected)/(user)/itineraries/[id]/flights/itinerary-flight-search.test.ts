import { itineraryFlightQuery, itineraryPagesFromParams, itineraryResultsHref, itineraryValidation, itineraryValuesFromParams } from "./itinerary-flight-search";

const defaults = { departureDate: "2028-12-30", returnDate: "2029-01-02" };

test("ITN-26: defaults dates from itinerary days and builds the one-way backend contract", () => {
  const values = itineraryValuesFromParams({ departureAirport: "CAI" }, defaults);
  expect(values).toMatchObject({ departureAirport: "CAI", departureDate: "2028-12-30", returnDate: "", tripType: "ONE_WAY" });
  const query = new URLSearchParams(itineraryFlightQuery(values));
  expect(query.get("departureAirport")).toBe("CAI");
  expect(query.get("tripType")).toBe("ONE_WAY");
  expect(query.get("departureDate")).toBe("2028-12-30");
  expect(query.has("arrivalAirport")).toBe(false);
  expect(query.get("outboundPage")).toBe("1");
  expect(query.has("returnDate")).toBe(false);
});

test("ITN-26: round-trip query preserves return date, separate pages and URL choice", () => {
  const values = itineraryValuesFromParams({ departureAirport: "LHR", tripType: "ROUND_TRIP" }, defaults);
  const query = new URLSearchParams(itineraryFlightQuery(values, { page: 2, returnPage: 3 }));
  expect(query.get("tripType")).toBe("ROUND_TRIP");
  expect(query.get("departureDate")).toBe(defaults.departureDate);
  expect(query.get("returnDate")).toBe(defaults.returnDate);
  expect(query.get("outboundPage")).toBe("2");
  expect(query.get("returnPage")).toBe("3");
  expect(itineraryResultsHref("aaaaaaaaaaaaaaaaaaaaaaaa", values, { page: 2, returnPage: 3, out: "f1", cabin: "ECONOMY" }))
    .toContain("out=f1");
});

test("ITN-26: invalid page values safely reset to page one", () => {
  expect(itineraryPagesFromParams({ outboundPage: "0", returnPage: "abc" })).toMatchObject({ page: 1, returnPage: 1 });
  expect(itineraryPagesFromParams({ outboundPage: "-2", returnPage: "1.5" })).toMatchObject({ page: 1, returnPage: 1 });
  expect(itineraryPagesFromParams({ outboundPage: "3", returnPage: "2" })).toMatchObject({ page: 3, returnPage: 2 });
});

const base = itineraryValuesFromParams({ departureAirport: "CAI", adults: "1", children: "0", infants: "0" }, defaults);

test("ITN-26: validation follows the backend contract, with no arrival airport or past-date rule", () => {
  expect(itineraryValidation(base)).toEqual({});
  expect(itineraryValidation({ ...base, departureDate: "2000-01-01" })).toEqual({});
  expect(itineraryValidation({ ...base, departureAirport: "" })).toEqual({ departureAirport: ["Choose the airport you fly from."] });
  expect(itineraryValidation({ ...base, departureDate: "2028-02-30" })).toHaveProperty("departureDate");
});

test("ITN-26: round-trip return date cannot be before the outbound date", () => {
  const round = { ...base, tripType: "ROUND_TRIP" as const, returnDate: "2028-12-29" };
  expect(itineraryValidation(round)).toEqual({ returnDate: ["Return cannot be before the outbound date."] });
  expect(itineraryValidation({ ...round, returnDate: "2028-12-30" })).toEqual({});
});

test("ITN-26: passenger and price limits match the flight search", () => {
  const errors = itineraryValidation({ ...base, adults: "0", children: "10", infants: "x", minPrice: "-1", maxPrice: "5" });
  expect(Object.keys(errors).sort()).toEqual(["adults", "children", "infants", "minPrice"]);
  expect(itineraryValidation({ ...base, adults: "1", infants: "2" })).toHaveProperty("infants");
  expect(itineraryValidation({ ...base, minPrice: "10", maxPrice: "5" })).toHaveProperty("maxPrice");
});
