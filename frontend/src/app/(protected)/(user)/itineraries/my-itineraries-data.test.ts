import { countryName, itineraryHref, myItinerariesHref, myItinerariesPath, startDateLabel } from "./my-itineraries-data";

test("GEN-05: server page requests have no invented size or sort parameters", () => {
  expect(myItinerariesPath(1)).toBe("/itineraries?page=1");
  expect(myItinerariesPath(3)).toBe("/itineraries?page=3");
  expect(myItinerariesHref()).toBe("/itineraries");
  expect(myItinerariesHref(2)).toBe("/itineraries?page=2");
});
test("ITN-03: opens the implemented editor and encodes the id", () => {
  expect(itineraryHref("trip/1")).toBe("/itineraries/trip%2F1/edit");
});
test("ITN-03: displays country codes as names and preserves unfamiliar values", () => {
  expect(countryName("EG")).toBe("Egypt");
  expect(countryName("IT")).toBe("Italy");
  expect(countryName("legacy-country")).toBe("legacy-country");
});
test.each([
  ["2028-02-29", "29 Feb 2028"], ["2026-12-31", "31 Dec 2026"],
  ["2027-01-01", "1 Jan 2027"],
])("ITN-03: formats date-only %s in UTC", (input, expected) => {
  expect(startDateLabel(input)).toBe(expected);
});
test("a malformed legacy date cannot crash the list", () => {
  expect(startDateLabel("unknown")).toBe("unknown");
});
