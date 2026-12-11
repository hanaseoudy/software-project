import { ApiError } from "@/lib/api";
import { countryLabel, dateLabel, readOverview, validItineraryId, type OverviewData, type OverviewFetch } from "./overview-data";
const id = "aaaaaaaaaaaaaaaaaaaaaaaa";
function fixture(cities = ["CAI", "CAI", "GIZ"]): OverviewData {
  const days = cities.map((cityId, i) => ({ id: `day-${i + 1}`, dayNumber: i + 1, cityId, notes: `Notes ${i + 1}`, date: `2028-02-${String(27 + i).padStart(2, "0")}` }));
  const groups: OverviewData["groups"] = [];
  for (const day of days) {
    let group = groups.at(-1);
    if (!group || group.city.cityId !== day.cityId) {
      group = { city: { cityId: day.cityId, name: day.cityId === "CAI" ? "Cairo" : "Giza", countryCode: "EG" },
        firstDay: day, lastDay: day, dayIds: [], dayCount: 0, budgetSubtotals: [] };
      groups.push(group);
    }
    group.dayIds.push(day.id); group.dayCount++; group.lastDay = day;
  }
  if (groups[0]) groups[0].budgetSubtotals = [{ currency: "USD", total: 12.34 }, { currency: "EUR", total: 0 }];
  return { itinerary: { id, title: "Egypt adventure", countryIds: ["EG", "IT"], startDate: "2028-02-27", visibility: "PRIVATE", dayCount: days.length, days }, days, groups };
}

function fetchFor(data: OverviewData) {
  return jest.fn(async (url: string) => {
    if (url.endsWith("/groups")) return { itineraryId: id, groups: data.groups };
    if (url.endsWith("/days")) return data.days.map(({ id, ...day }) => ({ ...day, _id: id, __v: 0, itineraryId: "internal" }));
    return data.itinerary;
  });
}
test("ITN-03: normalizes actual GET day _id fields and strips database metadata", async () => {
  const fetch = fetchFor(fixture());
  const result = await readOverview(fetch as OverviewFetch, id);
  expect(result.days).toEqual(fixture().days);
  expect(result.days[0]).not.toHaveProperty("__v");
  expect(result.days[0]).not.toHaveProperty("itineraryId");
  expect(fetch.mock.calls.map(([url]) => url)).toEqual([`/itineraries/${id}`, `/itineraries/${id}/days`, `/itineraries/${id}/groups`]);
});
test("ACC-11: ownership failure stops nested reads", async () => {
  const fetch = jest.fn().mockRejectedValue(new ApiError(404, "Not found"));
  await expect(readOverview(fetch, id)).rejects.toMatchObject({ status: 404 });
  expect(fetch).toHaveBeenCalledTimes(1);
});
test("ITN-09: repeated nonconsecutive city visits remain distinct with separate currencies", async () => {
  const data = fixture(["CAI", "GIZ", "CAI"]);
  expect((await readOverview(fetchFor(data) as OverviewFetch, id)).groups).toEqual(data.groups);
  expect(data.groups).toHaveLength(3);
});
test("GEN-04: empty itineraries have no invented days or groups", async () => {
  expect(await readOverview(fetchFor(fixture([])) as OverviewFetch, id)).toEqual(fixture([]));
});
test.each(["id", "day count", "date", "notes", "group id", "group date", "group city", "group order"])(
  "ITN-3: rejects inconsistent parallel reads: %s", async field => {
    const data = fixture();
    const fetch = fetchFor(data);
    const original = data.itinerary.days.map(day => ({ ...day }));
    data.itinerary.days = original;
    if (field === "id") data.itinerary.id = "other";
    if (field === "day count") data.itinerary.dayCount = 4;
    if (field === "date") original[0].date = "2028-03-01";
    if (field === "notes") original[0].notes = "Changed";
    if (field === "group id") data.groups[0].dayIds[0] = "stale-day";
    if (field === "group date") data.groups[0].firstDay = { ...data.groups[0].firstDay, date: "2028-03-01" };
    if (field === "group city") data.groups[0].city.cityId = "GIZ";
    if (field === "group order") data.groups.reverse();
    await expect(readOverview(fetch as OverviewFetch, id)).rejects.toMatchObject({ status: 409 });
  },
);
test("ITN-3: a failed groups request never returns partial totals", async () => {
  const fetch = fetchFor(fixture());
  fetch.mockImplementation(async url => { if (url.endsWith("/groups")) throw new ApiError(503, "Unavailable"); return fixture().itinerary; });
  await expect(readOverview(fetch as OverviewFetch, id)).rejects.toMatchObject({ status: 503 });
});
test.each(["", "invalid", "a".repeat(23), undefined, "x".repeat(24)])("ITN-3: rejects invalid or missing id %s", value => {
  expect(validItineraryId(value)).toBe(false);
});
test("ITN-3: accepts MongoDB ids and uses the existing UTC date formatter", () => {
  expect(validItineraryId(id)).toBe(true);
  expect(dateLabel("2028-02-29")).toBe("Tue 29 Feb 2028");
  expect(dateLabel("2027-01-01")).toBe("Fri 1 Jan 2027");
  expect(countryLabel("EG")).toBe("Egypt");
  expect(countryLabel("legacy")).toBe("legacy");
});
