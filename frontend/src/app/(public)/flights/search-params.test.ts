import {
  backendQuery,
  bookingHref,
  formatDuration,
  resultsHref,
  searchQuery,
  validateSearch,
  valuesFromParams,
  type FlightSearchValues,
} from "./search-params";

const VALID: FlightSearchValues = {
  ...valuesFromParams({}),
  departureAirport: "CAI",
  arrivalAirport: "DXB",
  departureDate: "2026-12-10",
};
const TODAY = "2026-12-05";

describe("flight search params (FLT-11, FLT-12, FLT-15)", () => {
  it("reads the URL with one adult, no children or infants and earliest departure first by default", () => {
    expect(valuesFromParams({ departureAirport: "cai" })).toEqual({
      departureAirport: "CAI",
      arrivalAirport: "",
      departureDate: "",
      returnDate: "",
      adults: "1",
      children: "0",
      infants: "0",
      cabinClass: "",
      minPrice: "",
      maxPrice: "",
      sort: "departureTime-asc",
    });
    expect(valuesFromParams({ sortBy: "duration", sortOrder: "desc" }).sort).toBe("duration-desc");
    expect(valuesFromParams({ sortBy: "rating" }).sort).toBe("departureTime-asc");
  });

  it("builds the backend query with its own keys and leaves empty values out", () => {
    expect(searchQuery({ ...VALID, returnDate: "2026-12-15", cabinClass: "BUSINESS", minPrice: "100", sort: "price-desc" })).toBe(
      "departureAirport=CAI&arrivalAirport=DXB&departureDate=2026-12-10&returnDate=2026-12-15&adults=1&children=0&infants=0&cabinClass=BUSINESS&minPrice=100&sortBy=price&sortOrder=desc",
    );
  });

  it("keeps the search, each list's page and the outbound choice in the results URL", () => {
    const href = resultsHref(VALID, { page: 2, returnPage: 1, out: "f1", cabin: "ECONOMY" });
    const query = new URLSearchParams(href.split("?")[1]);
    expect(href.startsWith("/flights?")).toBe(true);
    expect(query.get("page")).toBe("2");
    expect(query.has("returnPage")).toBe(false);
    expect(query.get("out")).toBe("f1");
    expect(query.get("departureAirport")).toBe("CAI");
  });

  it("sends the flights, cabin and party to the booking page", () => {
    expect(bookingHref({ adults: "2", children: "1", infants: "1" }, "f1", "ECONOMY", "f2")).toBe(
      "/flights/book?flight=f1&cabin=ECONOMY&return=f2&adults=2&children=1&infants=1",
    );
  });

  it("accepts a complete search", () => {
    expect(validateSearch(VALID, false, TODAY)).toEqual({});
    expect(validateSearch({ ...VALID, returnDate: "2026-12-10" }, true, TODAY)).toEqual({});
  });

  it("needs both airports, different from each other, and a departure date that is not past", () => {
    expect(validateSearch(valuesFromParams({}), false, TODAY)).toEqual({
      departureAirport: ["Choose the airport you fly from."],
      arrivalAirport: ["Choose the airport you fly to."],
      departureDate: ["Choose a departure date."],
    });
    expect(validateSearch({ ...VALID, arrivalAirport: "CAI" }, false, TODAY).arrivalAirport).toBeDefined();
    expect(validateSearch({ ...VALID, departureDate: "2026-12-04" }, false, TODAY).departureDate).toEqual([
      "Departure cannot be in the past.",
    ]);
    expect(validateSearch({ ...VALID, departureDate: "2026-02-30" }, false, TODAY).departureDate).toEqual([
      "Departure must be a real date.",
    ]);
  });

  it("FLT-12(a): a round trip needs a return date that is not before departure", () => {
    expect(validateSearch(VALID, true, TODAY).returnDate).toEqual(["Choose a return date, or switch to one way."]);
    expect(validateSearch({ ...VALID, returnDate: "2026-12-09" }, true, TODAY).returnDate).toEqual([
      "Return cannot be before departure.",
    ]);
  });

  it("FLT-12(b): 1–9 adults, and no more infants than adults", () => {
    expect(validateSearch({ ...VALID, adults: "0" }, false, TODAY).adults).toBeDefined();
    expect(validateSearch({ ...VALID, adults: "10" }, false, TODAY).adults).toBeDefined();
    expect(validateSearch({ ...VALID, children: "1.5" }, false, TODAY).children).toBeDefined();
    expect(validateSearch({ ...VALID, adults: "1", infants: "2" }, false, TODAY).infants).toEqual([
      "Each infant needs an adult: there cannot be more infants than adults.",
    ]);
    expect(validateSearch({ ...VALID, adults: "2", infants: "2" }, false, TODAY)).toEqual({});
  });

  it("FLT-15: shows an error when the minimum price is above the maximum (equal is fine)", () => {
    expect(validateSearch({ ...VALID, minPrice: "500", maxPrice: "100" }, false, TODAY).maxPrice).toEqual([
      "Maximum price cannot be less than the minimum price.",
    ]);
    expect(validateSearch({ ...VALID, minPrice: "100", maxPrice: "100" }, false, TODAY)).toEqual({});
    expect(validateSearch({ ...VALID, minPrice: "-1" }, false, TODAY).minPrice).toBeDefined();
  });

  it("GEN-05: always asks the backend for pages; returnPage only on a round trip", () => {
    const oneWay = new URLSearchParams(backendQuery(VALID));
    expect(oneWay.get("page")).toBe("1");
    expect(oneWay.has("returnPage")).toBe(false);
    const round = new URLSearchParams(backendQuery({ ...VALID, returnDate: "2026-12-15" }, { page: 2, returnPage: 3 }));
    expect(round.get("page")).toBe("2");
    expect(round.get("returnPage")).toBe("3");
    expect(round.get("departureAirport")).toBe("CAI");
  });

  it("writes the duration in hours and minutes", () => {
    expect(formatDuration({ durationMinutes: 150, departureTime: "", arrivalTime: "" })).toBe("2 h 30 min");
    expect(formatDuration({ departureTime: "2026-12-10T08:00:00Z", arrivalTime: "2026-12-10T08:45:00Z" })).toBe("45 min");
  });
});
