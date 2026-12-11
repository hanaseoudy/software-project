import { explorePath, exploreQuery, pageFromParams, publicSearchPath, valuesFromParams } from "./explore-data";

const values = { keyword: " Egypt ", country: "EG", city: "cairo", minDays: "3", maxDays: "7" };

test("reads the first URL value and safely defaults invalid pages", () => {
  expect(valuesFromParams({ keyword: ["egypt", "ignored"], country: "EG" })).toEqual({ keyword: "egypt", country: "EG", city: "", minDays: "", maxDays: "" });
  expect(pageFromParams({ page: "2" })).toBe(2);
  expect(pageFromParams({ page: "0" })).toBe(1);
  expect(pageFromParams({ page: "not-a-page" })).toBe(1);
});

test("serializes combined filters and omits page one", () => {
  expect(exploreQuery(values, 1)).toBe("keyword=Egypt&country=EG&city=cairo&minDays=3&maxDays=7");
  expect(publicSearchPath(values, 2)).toBe("/itineraries/public/search?keyword=Egypt&country=EG&city=cairo&minDays=3&maxDays=7&page=2");
  expect(explorePath(values, 1)).toBe("/explore?keyword=Egypt&country=EG&city=cairo&minDays=3&maxDays=7");
});

test("reset path contains no stale search parameters", () => {
  expect(explorePath({ keyword: "", country: "", city: "", minDays: "", maxDays: "" })).toBe("/explore");
});
