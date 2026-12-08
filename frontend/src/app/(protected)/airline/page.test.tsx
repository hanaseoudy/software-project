import { render, screen, within } from "@testing-library/react";

import { ApiError } from "@/lib/api";
import { serverFetch } from "@/lib/api/server";

import type { ModeratorFlight } from "./my-flights";
import AirlineHomePage, { dynamic } from "./page";

jest.mock("@/lib/api/server", () => ({ serverFetch: jest.fn() }));
jest.mock("@/components/auth", () => ({ SessionRecovery: () => <p>session recovery</p> }));

const mockServerFetch = serverFetch as jest.MockedFunction<typeof serverFetch>;

// GET /api/flights items (backend FlightsService.listMyFlights), fictional data.
const flight = (id: string, flightNumber: string, status: ModeratorFlight["status"]): ModeratorFlight => ({
  _id: id,
  flightNumber,
  status,
  airline: { name: "Test Air", code: "TST" },
  departureAirport: { iataCode: "CAI", city: "Cairo", timezone: "Africa/Cairo" },
  arrivalAirport: { iataCode: "DXB", city: "Dubai", timezone: "Asia/Dubai" },
  departureTime: "2026-12-20T10:00:00.000Z",
  arrivalTime: "2026-12-20T13:00:00.000Z",
  cabins: [
    { cabinClass: "ECONOMY", totalSeats: 100, bookedSeats: 40, heldSeats: 2 },
    { cabinClass: "BUSINESS", totalSeats: 20, bookedSeats: 5, heldSeats: 0 },
  ],
});

const pageOf = (items: ModeratorFlight[], total = items.length, page = 1) => ({
  items,
  total,
  page,
  pageSize: 10,
  totalPages: Math.ceil(total / 10),
});

async function renderPage(searchParams: Record<string, string> = {}) {
  render(await AirlineHomePage({ searchParams: Promise.resolve(searchParams) }));
}

beforeEach(() => mockServerFetch.mockReset());

describe("/airline page (FLT-9)", () => {
  it("PDF §9: is Dynamic SSR and asks GET /api/flights for the requested page", async () => {
    mockServerFetch.mockResolvedValue(pageOf([], 0, 3));
    await renderPage({ page: "3" });
    expect(dynamic).toBe("force-dynamic");
    expect(mockServerFetch).toHaveBeenCalledTimes(1);
    expect(mockServerFetch).toHaveBeenCalledWith("/flights?page=3");
  });

  it("FLT-30: lists each flight with route, local departure time, seats and status (Scheduled, Cancelled, Departed)", async () => {
    mockServerFetch.mockResolvedValue(
      pageOf([flight("f1", "TS100", "SCHEDULED"), flight("f2", "TS200", "CANCELLED"), flight("f3", "TS300", "DEPARTED")]),
    );
    await renderPage();

    expect(screen.getByRole("heading", { level: 1, name: "Your flights" })).toBeInTheDocument();
    expect(screen.getByText("Test Air")).toBeInTheDocument();
    const rows = within(screen.getByRole("region", { name: /Flights/ })).getAllByRole("listitem");
    expect(rows).toHaveLength(3);
    expect(rows[0]).toHaveTextContent("TS100");
    expect(rows[0]).toHaveTextContent("CAI → DXB");
    expect(rows[0]).toHaveTextContent("Departs Sun 20 Dec 2026, 12:00 GMT+2");
    expect(rows[0]).toHaveTextContent("45 of 120 seats booked");
    expect(within(rows[0]).getByText("Scheduled")).toBeInTheDocument();
    expect(within(rows[1]).getByText("Cancelled")).toBeInTheDocument();
    expect(within(rows[2]).getByText("Departed")).toBeInTheDocument();
  });

  it("links to create a flight, edit a scheduled one (view the others) and see each flight's bookings", async () => {
    mockServerFetch.mockResolvedValue(pageOf([flight("f1", "TS100", "SCHEDULED"), flight("f2", "TS200", "CANCELLED")]));
    await renderPage();

    expect(screen.getByRole("link", { name: "Add flight" })).toHaveAttribute("href", "/airline/flights/new");
    expect(screen.getByRole("link", { name: "Edit flight TS100" })).toHaveAttribute("href", "/airline/flights/f1");
    expect(screen.getByRole("link", { name: "View flight TS200" })).toHaveAttribute("href", "/airline/flights/f2");
    expect(screen.queryByRole("link", { name: "Edit flight TS200" })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Bookings of flight TS100" })).toHaveAttribute(
      "href",
      "/airline/flights/f1/bookings",
    );
  });

  it("GEN-05: shows page links when there is more than one page", async () => {
    mockServerFetch.mockResolvedValue(pageOf([flight("f1", "TS100", "SCHEDULED")], 25, 2));
    await renderPage({ page: "2" });
    expect(screen.getByRole("link", { name: /next/i })).toHaveAttribute("href", "/airline?page=3");
  });

  it("GEN-04: no flights yet shows an empty state with 'Add flight'", async () => {
    mockServerFetch.mockResolvedValue(pageOf([], 0));
    await renderPage();
    expect(screen.getByText("No flights yet")).toBeInTheDocument();
    // Only the empty state's button, not a second one in the header.
    expect(screen.getAllByRole("link", { name: "Add flight" })).toHaveLength(1);
  });

  it("GEN-05: a page past the end offers the first page", async () => {
    mockServerFetch.mockResolvedValue(pageOf([], 5, 4));
    await renderPage({ page: "4" });
    expect(screen.getByRole("link", { name: "First page" })).toHaveAttribute("href", "/airline");
  });

  it("a moderator with no airline assigned (404) is told to ask an admin", async () => {
    mockServerFetch.mockRejectedValue(new ApiError(404, "No airline assigned to this moderator"));
    await renderPage();
    expect(screen.getByText("No airline is linked to your account")).toBeInTheDocument();
    // Without an airline there is nothing to add flights to.
    expect(screen.queryByRole("link", { name: "Add flight" })).not.toBeInTheDocument();
  });

  it("ACC-04: an expired session (401) renders the session recovery instead of re-throwing", async () => {
    mockServerFetch.mockRejectedValue(new ApiError(401, "Unauthorized"));
    await renderPage();
    expect(screen.getByText("session recovery")).toBeInTheDocument();
  });

  it("GEN-16: any other error shows the message with a way to try again", async () => {
    mockServerFetch.mockRejectedValue(new ApiError(500, "Server error"));
    await renderPage({ page: "2" });
    expect(screen.getByText("We couldn't load your flights")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Try again" })).toHaveAttribute("href", "/airline?page=2");
  });
});
