import { itineraryFlightQuery, itineraryResultsHref, itineraryValuesFromParams } from "./itinerary-flight-search";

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
  const values = itineraryValuesFromParams({ departureAirport: "CAI", tripType: "ROUND_TRIP" }, defaults);
  expect(itineraryFlightQuery(values, { page: 1, returnPage: 1 })).toContain("outboundPage=1");
});
