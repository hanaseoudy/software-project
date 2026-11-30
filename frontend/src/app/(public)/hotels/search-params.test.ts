import { hasSearch, nights, searchQuery, validateSearch, valuesFromParams, type HotelSearchValues } from "./search-params";

const TODAY = "2026-12-01";
const VALID: HotelSearchValues = {
  country: "c-eg",
  city: "",
  checkIn: "2026-12-10",
  checkOut: "2026-12-14",
  guests: "3",
  rooms: "1",
  minPrice: "",
  maxPrice: "",
  minRating: "",
  sort: "",
};

describe("validateSearch (HTL-11, HTL-12)", () => {
  it("accepts a city or a country with valid dates and counts", () => {
    expect(validateSearch(VALID, TODAY)).toEqual({});
    expect(validateSearch({ ...VALID, country: "", city: "c-cairo" }, TODAY)).toEqual({});
  });

  it("needs a destination, under the backend's 'destination' key", () => {
    expect(validateSearch({ ...VALID, country: "" }, TODAY)).toEqual({ destination: ["Choose a city or a country."] });
  });

  it("refuses check-in in the past, but allows today", () => {
    expect(validateSearch({ ...VALID, checkIn: "2026-11-30" }, TODAY).checkIn).toEqual(["Check-in cannot be in the past."]);
    expect(validateSearch({ ...VALID, checkIn: TODAY }, TODAY)).toEqual({});
  });

  it("needs check-out after check-in (the same day is refused)", () => {
    expect(validateSearch({ ...VALID, checkOut: "2026-12-10" }, TODAY).checkOut).toEqual(["Check-out must be after check-in."]);
    expect(validateSearch({ ...VALID, checkOut: "2026-12-11" }, TODAY)).toEqual({});
    expect(validateSearch({ ...VALID, checkOut: "2026-02-30" }, TODAY).checkOut).toEqual(["Check-out must be a real date."]);
  });

  it("needs whole numbers of at least 1 for guests and rooms", () => {
    expect(validateSearch({ ...VALID, guests: "0", rooms: "1.5" }, TODAY)).toEqual({
      guests: ["Guests must be a whole number of at least 1."],
      rooms: ["Rooms must be a whole number of at least 1."],
    });
  });

  it("checks the price filters: 0 or more, max not below min (inclusive)", () => {
    expect(validateSearch({ ...VALID, minPrice: "0", maxPrice: "0" }, TODAY)).toEqual({});
    expect(validateSearch({ ...VALID, minPrice: "-1" }, TODAY).minPrice).toEqual(["Minimum price must be a number of 0 or more."]);
    expect(validateSearch({ ...VALID, minPrice: "200", maxPrice: "100" }, TODAY).maxPrice).toEqual([
      "Maximum price cannot be less than the minimum price.",
    ]);
  });
});

describe("URL <-> form values", () => {
  it("builds the backend query with sortBy and sortOrder, leaving empty fields out", () => {
    expect(searchQuery({ ...VALID, minRating: "4", sort: "price-desc" }, 2)).toBe(
      "country=c-eg&checkIn=2026-12-10&checkOut=2026-12-14&guests=3&rooms=1&minRating=4&sortBy=price&sortOrder=desc&page=2",
    );
  });

  it("reads the URL back, with rooms defaulting to 1", () => {
    const values = valuesFromParams({ city: "c-cairo", checkIn: "2026-12-10", sortBy: "rating", sortOrder: "desc" });
    expect(values).toMatchObject({ city: "c-cairo", checkIn: "2026-12-10", rooms: "1", sort: "rating-desc" });
    expect(valuesFromParams({ sortBy: "name" }).sort).toBe("");
  });

  it("treats a bare /hotels (or only a page) as no search yet", () => {
    expect(hasSearch({})).toBe(false);
    expect(hasSearch({ page: "2" })).toBe(false);
    expect(hasSearch({ city: "c-cairo" })).toBe(true);
  });

  it("counts nights", () => {
    expect(nights("2026-12-30", "2027-01-02")).toBe(3);
  });
});
