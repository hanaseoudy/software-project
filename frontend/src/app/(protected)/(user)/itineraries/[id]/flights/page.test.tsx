import { render, screen } from "@testing-library/react";
import { notFound } from "next/navigation";

import { ApiError } from "@/lib/api";
import { serverFetch } from "@/lib/api/server";

import Page from "./page";
import { readOverview } from "../overview-data";

jest.mock("@/lib/api/server", () => ({ serverFetch: jest.fn() }));
jest.mock("@/components/auth", () => ({ SessionRecovery: () => <p>Session recovery</p> }));
jest.mock("@/app/(public)/flights/flight-results", () => ({ FlightResults: () => <p>Flight results</p> }));
jest.mock("./itinerary-flight-form", () => ({
  ItineraryFlightForm: ({ errors, defaultReturnDate }: { errors?: Record<string, string[]>; defaultReturnDate?: string }) =>
    <p>Form (return default {defaultReturnDate}){errors ? ` errors ${JSON.stringify(errors)}` : ""}</p>,
}));
jest.mock("../overview-data", () => ({ ...jest.requireActual("../overview-data"), readOverview: jest.fn() }));
const NOT_FOUND = new Error("NEXT_NOT_FOUND");
jest.mock("next/navigation", () => ({ ...jest.requireActual("next/navigation"), notFound: jest.fn(() => { throw NOT_FOUND; }) }));

const id = "507f1f77bcf86cd799439099";
const overview = {
  itinerary: { title: "Nile trip" },
  days: [{ id: "d1", dayNumber: 1, cityId: "cairo", notes: "", date: "2028-12-30" }, { id: "d2", dayNumber: 2, cityId: "cairo", notes: "", date: "2029-01-02" }],
  groups: [{ city: { cityId: "cairo", name: "Cairo", countryCode: "EG" } }],
};
const fetcher = jest.mocked(serverFetch);
const open = (query: Record<string, string> = { departureAirport: "LHR" }) => Page({ params: Promise.resolve({ id }), searchParams: Promise.resolve(query) });

beforeEach(() => {
  fetcher.mockReset();
  jest.mocked(readOverview).mockReset().mockResolvedValue(overview as never);
  jest.mocked(notFound).mockClear();
});

test("ITN-26: searches the owner endpoint and passes the last day as the return default", async () => {
  fetcher.mockResolvedValue({ outbound: { items: [], total: 0, page: 1, pageSize: 10, totalPages: 0 } } as never);
  render(await open());
  expect(fetcher).toHaveBeenCalledWith(expect.stringMatching(new RegExp(`^/itineraries/${id}/flights\\?departureAirport=LHR&tripType=ONE_WAY&departureDate=2028-12-30`)));
  expect(screen.getByText(/Form \(return default 2029-01-02\)/)).toBeVisible();
  expect(screen.getByText("Flight results")).toBeVisible();
});

test("does not search before an origin airport is chosen", async () => {
  render(await open({}));
  expect(fetcher).not.toHaveBeenCalled();
  expect(screen.queryByText("Flight results")).not.toBeInTheDocument();
});

test("an expired session shows session recovery", async () => {
  fetcher.mockRejectedValue(new ApiError(401, "Not authenticated"));
  render(await open());
  expect(screen.getByText("Session recovery")).toBeVisible();
});

test("a removed itinerary is a not-found page", async () => {
  fetcher.mockRejectedValue(new ApiError(404, "Itinerary not found"));
  await expect(open()).rejects.toBe(NOT_FOUND);
  expect(notFound).toHaveBeenCalled();
});

test("backend validation errors are passed to the form", async () => {
  fetcher.mockRejectedValue(new ApiError(400, "Validation failed", { returnDate: ["Return date cannot be before departure date"] }));
  render(await open());
  expect(screen.getByText(/errors \{"returnDate":\["Return date cannot be before departure date"\]\}/)).toBeVisible();
});

test("other failures show a retry error", async () => {
  fetcher.mockRejectedValue(new ApiError(503, "Unavailable"));
  render(await open());
  expect(screen.getByText("We couldn't search flights")).toBeVisible();
  expect(screen.getByRole("link", { name: "Try again" })).toHaveAttribute("href", `/itineraries/${id}/flights`);
});

test("an itinerary without days asks for a day first", async () => {
  jest.mocked(readOverview).mockResolvedValue({ ...overview, days: [] } as never);
  render(await open());
  expect(screen.getByText("Add a day before searching flights")).toBeVisible();
  expect(fetcher).not.toHaveBeenCalled();
});
