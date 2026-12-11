import { groupDates, hotelSearchPath, hotelSearchQuery, pageFromParams, valuesFromParams } from "./itinerary-hotel-search";

const group = (lastDate: string) => ({
  city: { cityId: "CAI", name: "Cairo", countryCode: "EG" },
  firstDay: { id: "507f1f77bcf86cd799439011", dayNumber: 1, date: "2028-12-31" },
  lastDay: { id: "507f1f77bcf86cd799439012", dayNumber: 2, date: lastDate },
  dayIds: ["507f1f77bcf86cd799439011", "507f1f77bcf86cd799439012"], dayCount: 2, budgetSubtotals: [],
});

test.each([["2028-12-31", "2029-01-01"], ["2028-02-28", "2028-02-29"], ["2028-02-29", "2028-03-01"]])("derives checkout after the group's last day across calendar boundaries", (lastDate, checkOut) => {
  expect(groupDates(group(lastDate))).toEqual({ checkIn: "2028-12-31", checkOut });
});

test("uses the backend's owner-search query contract and fixed route", () => {
  const values = { groupFirstDayId: "507f1f77bcf86cd799439011", guests: "2", rooms: "1" };
  expect(hotelSearchQuery(values, 1)).toBe("groupFirstDayId=507f1f77bcf86cd799439011&guests=2&rooms=1");
  expect(hotelSearchPath("507f1f77bcf86cd799439099", values, 2)).toBe("/itineraries/507f1f77bcf86cd799439099/hotels?groupFirstDayId=507f1f77bcf86cd799439011&guests=2&rooms=1&page=2");
});

test("parses URL values and safely defaults invalid pages", () => {
  expect(valuesFromParams({ groupFirstDayId: "day", guests: "2", rooms: ["3", "4"] })).toEqual({ groupFirstDayId: "day", guests: "2", rooms: "3" });
  expect(pageFromParams({ page: "0" })).toBe(1);
  expect(pageFromParams({ page: "2" })).toBe(2);
});
