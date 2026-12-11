import { render, screen } from "@testing-library/react";

import { ApiError } from "@/lib/api";
import { serverFetch } from "@/lib/api/server";

import Page from "./page";

jest.mock("@/lib/api/server", () => ({ serverFetch: jest.fn() }));
jest.mock("@/components/auth", () => ({ SessionRecovery: () => <p>Session recovery</p> }));

const fetcher = jest.mocked(serverFetch);
const id = "507f1f77bcf86cd799439099";
const firstDay = "507f1f77bcf86cd799439011";
const groups = { itineraryId: id, groups: [{
  city: { cityId: "CAI", name: "Cairo", countryCode: "EG" },
  firstDay: { id: firstDay, dayNumber: 1, date: "2099-12-31" },
  lastDay: { id: "507f1f77bcf86cd799439012", dayNumber: 2, date: "2099-12-31" },
  dayIds: [firstDay], dayCount: 1, budgetSubtotals: [],
}] };
const results = { items: [{ id: "507f1f77bcf86cd799439088", name: "Nile Palace", address: "Corniche", city: "city", country: "country", starRating: 5, image: null, averageRating: 4.5, reviewCount: 2, availableRooms: 3, lowestPricePerNight: 120 }], total: 1, page: 1, pageSize: 10, totalPages: 1 };

beforeEach(() => { fetcher.mockReset(); fetcher.mockImplementation(async path => path.endsWith("/groups") ? groups : results as never); });

test("SSR loads groups then the owner hotel endpoint and reuses HTL-1 result links", async () => {
  render(await Page({ params: Promise.resolve({ id }), searchParams: Promise.resolve({ groupFirstDayId: firstDay, guests: "2", rooms: "1" }) }));
  expect(fetcher.mock.calls.map(([path]) => path)).toEqual([`/itineraries/${id}/groups`, `/itineraries/${id}/hotels?groupFirstDayId=${firstDay}&guests=2&rooms=1`]);
  expect(screen.getByRole("heading", { name: "Nile Palace" })).toBeVisible();
  expect(screen.getByRole("link", { name: "See rooms at Nile Palace" })).toHaveAttribute("href", "/hotels/507f1f77bcf86cd799439088?checkIn=2099-12-31&checkOut=2100-01-01");
});

test("owner endpoint failures are rendered without leaking an exception", async () => {
  fetcher.mockRejectedValueOnce(new ApiError(503, "Unavailable"));
  render(await Page({ params: Promise.resolve({ id }), searchParams: Promise.resolve({}) }));
  expect(screen.getByRole("alert")).toHaveTextContent("We couldn't load the itinerary groups");
});
