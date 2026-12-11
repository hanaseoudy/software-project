import { render, screen, within } from "@testing-library/react";

import { ApiError } from "@/lib/api";
import { serverFetch } from "@/lib/api/server";

import { MyItinerariesList } from "./my-itineraries-list";
import type { MyItinerary, MyItinerariesPage } from "./my-itineraries-data";

jest.mock("@/lib/api/server", () => ({ serverFetch: jest.fn() }));
jest.mock("@/components/auth", () => ({ SessionRecovery: () => <p>Recovering session</p> }));
const fetchPage = jest.mocked(serverFetch);
const trip = (id: string, overrides: Partial<MyItinerary> = {}): MyItinerary => ({
  id, title: `Trip ${id}`, countryIds: ["EG", "IT"], startDate: "2028-02-29",
  dayCount: 4, visibility: "PRIVATE", ...overrides,
});
const answer = (items: MyItinerary[], page = 1, total = items.length): MyItinerariesPage => ({
  items, page, total, pageSize: 10, totalPages: Math.ceil(total / 10),
});
beforeEach(() => fetchPage.mockReset());
async function show(data: MyItinerariesPage, page = data.page) {
  fetchPage.mockResolvedValue(data);
  render(await MyItinerariesList({ page }));
}

test("ITN-03: displays all summary fields, Public and Private, and supported card links", async () => {
  await show(answer([trip("a", { visibility: "PUBLIC" }), trip("b")]));
  const cards = screen.getAllByRole("listitem");
  expect(within(cards[0]).getByRole("heading", { level: 2, name: "Trip a" })).toBeVisible();
  expect(within(cards[0]).getByText("Egypt, Italy")).toBeVisible();
  expect(within(cards[0]).getByText("29 Feb 2028")).toHaveAttribute("dateTime", "2028-02-29");
  expect(within(cards[0]).getByText("4 days")).toBeVisible();
  expect(within(cards[0]).getByText("Public")).toBeVisible();
  expect(within(cards[1]).getByText("Private")).toBeVisible();
  expect(screen.getByRole("link", { name: "Open itinerary editor: Trip a" })).toHaveAttribute("href", "/itineraries/a/edit");
  expect(fetchPage).toHaveBeenCalledTimes(1);
  expect(fetchPage).toHaveBeenCalledWith("/itineraries?page=1");
});

test("ITN-03: preserves globally sorted backend order, including ties; never sorts a fetched page", async () => {
  await show(answer([trip("z", { title: "Newest" }), trip("a", { title: "Middle" }), trip("m", { title: "Oldest" })]));
  expect(screen.getAllByRole("heading", { level: 2 }).map(h => h.textContent)).toEqual(["Newest", "Middle", "Oldest"]);
});

test("GEN-05: renders ten server rows and correct links/count on page two", async () => {
  await show(answer(Array.from({ length: 10 }, (_, i) => trip(String(i))), 2, 24));
  expect(fetchPage).toHaveBeenCalledWith("/itineraries?page=2");
  expect(within(screen.getByRole("list", { name: "My itineraries" })).getAllByRole("listitem")).toHaveLength(10);
  expect(screen.getByText("Showing 11-20 of 24 itineraries")).toBeVisible();
  const navigation = screen.getByRole("navigation", { name: "My itineraries pages" });
  expect(within(navigation).getByRole("link", { name: /next/i })).toHaveAttribute("href", "/itineraries?page=3");
  expect(within(navigation).getByRole("link", { name: /previous/i })).toHaveAttribute("href", "/itineraries");
  expect(within(navigation).getByLabelText("Page 2")).toHaveAttribute("aria-current", "page");
});

test("GEN-05: a partial last page uses returned row count; no next page", async () => {
  await show(answer([trip("last")], 2, 11));
  expect(screen.getByText("Showing 11-11 of 11 itineraries")).toBeVisible();
  expect(screen.queryByRole("link", { name: /next/i })).not.toBeInTheDocument();
});

test("GEN-04: no plans shows friendly empty state without pagination", async () => {
  await show(answer([]));
  expect(screen.getByRole("status")).toHaveTextContent("Your next adventure starts here");
  expect(screen.getByText(/No itineraries yet/)).toBeVisible();
  expect(screen.queryByRole("navigation")).not.toBeInTheDocument();
});

test("GEN-05: an out-of-range page offers a working first-page link", async () => {
  await show(answer([], 9, 11));
  expect(screen.getByRole("status")).toHaveTextContent("There are no itineraries on this page");
  expect(screen.getByRole("link", { name: "Go to the first page" })).toHaveAttribute("href", "/itineraries");
});

test("ITN-03: singular and zero-day trips are displayed without dropping them", async () => {
  await show(answer([trip("one", { dayCount: 1 }), trip("zero", { dayCount: 0 })]));
  expect(screen.getByText("1 day")).toBeVisible();
  expect(screen.getByText("0 days")).toBeVisible();
});

test("ITN-03: a single trip has singular count and no unnecessary pagination", async () => {
  await show(answer([trip("one")]));
  expect(screen.getByText("Showing 1-1 of 1 itinerary")).toBeVisible();
  expect(screen.queryByRole("navigation")).not.toBeInTheDocument();
});

test("ITN-03: 401 renders shared session recovery instead of private content or empty state", async () => {
  fetchPage.mockRejectedValue(new ApiError(401, "Expired"));
  render(await MyItinerariesList({ page: 1 }));
  expect(screen.getByText("Recovering session")).toBeVisible();
  expect(screen.queryByRole("list")).not.toBeInTheDocument();
  expect(screen.queryByText(/No itineraries yet/)).not.toBeInTheDocument();
});

test.each([0, 403, 404, 500])("GEN-16: API failure %s displays a safe message and retry for the current page", async status => {
  fetchPage.mockRejectedValue(new ApiError(status, "Please try again later."));
  render(await MyItinerariesList({ page: 2 }));
  expect(screen.getByRole("alert")).toHaveTextContent("Please try again later.");
  expect(screen.getByRole("link", { name: "Try again" })).toHaveAttribute("href", "/itineraries?page=2");
  expect(screen.queryByRole("list")).not.toBeInTheDocument();
});

test("GEN-16: unexpected errors never expose implementation details", async () => {
  fetchPage.mockRejectedValue(new Error("private implementation detail"));
  render(await MyItinerariesList({ page: 1 }));
  expect(screen.getByRole("alert")).toHaveTextContent("Something went wrong. Please try again.");
  expect(screen.queryByText(/private implementation/)).not.toBeInTheDocument();
});

test("GEN-17: long titles/countries retain semantic links and responsive wrapping", async () => {
  await show(answer([trip("long", { title: "An exceptionally long itinerary ".repeat(8), countryIds: ["EG", "IT", "FR", "GB"] })]));
  const link = screen.getByRole("link", { name: /^Open itinerary editor/ });
  expect(link).toHaveClass("focus-visible:outline-2");
  expect(screen.getByRole("heading", { level: 2 })).toHaveClass("break-words");
  expect(screen.getByRole("list")).toHaveClass("md:grid-cols-2");
});
