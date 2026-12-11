import { render, screen } from "@testing-library/react";
import { ApiError } from "@/lib/api";
import { serverFetch } from "@/lib/api/server";
import OverviewPage, { dynamic, metadata } from "./page";
import Loading from "./loading";

jest.mock("@/lib/api/server", () => ({ serverFetch: jest.fn() }));
jest.mock("@/components/auth", () => ({ SessionRecovery: () => <p>Recovering session</p> }));
jest.mock("./itinerary-overview", () => ({ ItineraryOverview: ({ initial, initialBookingsError }: { initial: { itinerary: { title: string } }; initialBookingsError?: string }) => <><h1>{initial.itinerary.title}</h1>{initialBookingsError && <p>Bookings error: {initialBookingsError}</p>}</> }));
jest.mock("next/navigation", () => ({ notFound: () => { throw new Error("NEXT_NOT_FOUND"); } }));
const id = "aaaaaaaaaaaaaaaaaaaaaaaa";
const fetch = jest.mocked(serverFetch);
beforeEach(() => fetch.mockReset());
const page = (value: unknown = id) => OverviewPage({ params: Promise.resolve({ id: value as string }) });
test("ITN-3 / PDF section 9: uses dynamic SSR and private-neutral metadata", () => {
  expect(dynamic).toBe("force-dynamic");
  expect(metadata.title).toBe("My itinerary");
});
test("ITN-03: renders owner data from all three verified endpoints", async () => {
  fetch.mockImplementation(async path => {
    if (path.endsWith("/bookings")) return { items: [], total: 0, page: 1, pageSize: 10, totalPages: 0 } as never;
    if (path.endsWith("/groups")) return { itineraryId: id, groups: [] } as never;
    if (path.endsWith("/days")) return [] as never;
    return { id, title: "Owner trip", countryIds: ["EG"], startDate: "2027-01-01", visibility: "PRIVATE", dayCount: 0, days: [] } as never;
  });
  render(await page());
  expect(screen.getByRole("heading", { name: "Owner trip" })).toBeVisible();
  expect(fetch).toHaveBeenCalledTimes(4);
});
test.each(["", undefined, "bad", "x".repeat(24)])("ITN-3: invalid/missing id %s avoids backend requests", async value => {
  await expect(OverviewPage({ params: Promise.resolve({ id: value as string }) })).rejects.toThrow("NEXT_NOT_FOUND");
  expect(fetch).not.toHaveBeenCalled();
});
test.each([400, 403, 404])("ACC-11: response %s hides inaccessible/private itinerary existence", async status => {
  fetch.mockRejectedValue(new ApiError(status, "Private detail"));
  await expect(page()).rejects.toThrow("NEXT_NOT_FOUND");
  expect(fetch).toHaveBeenCalledTimes(1);
});
test("ACC-11: unauthenticated request renders existing session recovery", async () => {
  fetch.mockRejectedValue(new ApiError(401, "Expired"));
  render(await page());
  expect(screen.getByText("Recovering session")).toBeVisible();
});
test.each([0, 409, 500, 503])("GEN-16: status %s has friendly error and working retry", async status => {
  fetch.mockRejectedValue(new ApiError(status, "Please try again"));
  render(await page());
  expect(screen.getByRole("alert")).toHaveTextContent("Please try again");
  expect(screen.getByRole("link", { name: "Try again" })).toHaveAttribute("href", `/itineraries/${id}`);
});
test("GEN-16: unexpected errors do not expose internals", async () => {
  fetch.mockRejectedValue(new Error("internal error"));
  render(await page());
  expect(screen.queryByText("internal error")).not.toBeInTheDocument();
  expect(screen.getByRole("alert")).toBeVisible();
});
test("GEN-16: route loading state has an accessible status", () => {
  render(<Loading />);
  expect(screen.getByRole("status")).toHaveTextContent("Loading your itinerary");
});

const withBookings = (bookings: () => unknown) => fetch.mockImplementation(async path => {
  if (path.endsWith("/bookings")) return bookings() as never;
  if (path.endsWith("/groups")) return { itineraryId: id, groups: [] } as never;
  if (path.endsWith("/days")) return [] as never;
  return { id, title: "Owner trip", countryIds: ["EG"], startDate: "2027-01-01", visibility: "PRIVATE", dayCount: 0, days: [] } as never;
});
test("ITN-27: a session that expires before the bookings request shows session recovery", async () => {
  withBookings(() => { throw new ApiError(401, "Expired"); });
  render(await page());
  expect(screen.getByText("Recovering session")).toBeVisible();
  expect(screen.queryByRole("heading", { name: "Owner trip" })).not.toBeInTheDocument();
});
test.each([403, 404])("ITN-27: bookings answered with %s is a real not-found page", async status => {
  withBookings(() => { throw new ApiError(status, "Itinerary not found"); });
  await expect(page()).rejects.toThrow("NEXT_NOT_FOUND");
});
test("ITN-27: other bookings failures keep the itinerary and show the bookings error", async () => {
  withBookings(() => { throw new ApiError(503, "Bookings unavailable"); });
  render(await page());
  expect(screen.getByRole("heading", { name: "Owner trip" })).toBeVisible();
  expect(screen.getByText("Bookings error: Bookings unavailable")).toBeVisible();
});
