import { render, screen, within } from "@testing-library/react";

import { ApiError } from "@/lib/api";
import { serverFetch } from "@/lib/api/server";

import FlightSearchPage from "./page";
import type { FlightSearchFlight } from "./search-params";

jest.mock("@/lib/api/server", () => ({ serverFetch: jest.fn() }));
jest.mock("./search-form", () => ({
  FlightSearchForm: ({ initialErrors }: { initialErrors: Record<string, string[]> }) => (
    <p>search form{Object.keys(initialErrors).length > 0 ? ` with errors ${JSON.stringify(initialErrors)}` : ""}</p>
  ),
}));
const mockServerFetch = serverFetch as jest.MockedFunction<typeof serverFetch>;

const CAI = { iataCode: "CAI", name: "Cairo International", city: "Cairo", timezone: "Africa/Cairo" };
const DXB = { iataCode: "DXB", name: "Dubai International", city: "Dubai", timezone: "Asia/Dubai" };

function flight(id: string, number: string, overrides: Partial<FlightSearchFlight> = {}): FlightSearchFlight {
  return {
    _id: id,
    flightNumber: number,
    airline: { name: "EgyptAir", code: "MS" },
    departureAirport: CAI,
    arrivalAirport: DXB,
    departureTime: "2026-12-10T08:00:00.000Z",
    arrivalTime: "2026-12-10T11:00:00.000Z",
    durationMinutes: 180,
    cabins: [
      { cabinId: `${id}-e`, cabinClass: "ECONOMY", seatsRemaining: 12, fare: 200, totalPrice: 420 },
      { cabinId: `${id}-b`, cabinClass: "BUSINESS", seatsRemaining: 1, fare: 900, totalPrice: 1890 },
    ],
    ...overrides,
  };
}

const ONE_WAY = { departureAirport: "CAI", arrivalAirport: "DXB", departureDate: "2026-12-10", adults: "2", infants: "1" };

async function renderPage(params: Record<string, string> = ONE_WAY) {
  render(await FlightSearchPage({ searchParams: Promise.resolve(params) }));
}

const linkHref = (name: string | RegExp) => screen.getByRole("link", { name }).getAttribute("href");

beforeEach(() => mockServerFetch.mockReset());

describe("/flights page (FLT-11, FLT-12, FLT-15, GEN-04, GEN-05, GEN-06)", () => {
  it("shows only the form before a search, without calling the backend", async () => {
    await renderPage({});
    expect(screen.getByRole("heading", { level: 1, name: "Find a flight" })).toBeInTheDocument();
    expect(screen.getByText("search form")).toBeInTheDocument();
    expect(mockServerFetch).not.toHaveBeenCalled();
  });

  it("searches on the server and lists flights in each airport's local time with a way to select a cabin", async () => {
    mockServerFetch.mockResolvedValue({ outbound: [flight("f1", "MS901")] });
    await renderPage({ ...ONE_WAY, cabinClass: "", sortBy: "price", sortOrder: "asc" });

    expect(mockServerFetch).toHaveBeenCalledWith(
      "/flights/search?departureAirport=CAI&arrivalAirport=DXB&departureDate=2026-12-10&adults=2&children=0&infants=1&sortBy=price&sortOrder=asc",
    );
    expect(screen.getByRole("heading", { name: "CAI to DXB" })).toBeInTheDocument();
    expect(screen.getByText(/2 adults, 1 infant/)).toBeInTheDocument();
    const card = screen.getByRole("heading", { name: "EgyptAir MS901" }).closest("article")!;
    // GEN-06: 08:00 UTC is 10:00 in Cairo; 11:00 UTC is 15:00 in Dubai.
    expect(within(card).getByText("Thu 10 Dec 2026, 10:00")).toBeInTheDocument();
    expect(within(card).getByText("Thu 10 Dec 2026, 15:00")).toBeInTheDocument();
    expect(within(card).getByText("3 h")).toBeInTheDocument();
    expect(within(card).getByText("USD 420.00")).toBeInTheDocument();
    expect(within(card).getByText("1 seat left")).toBeInTheDocument();
    expect(linkHref("Select Economy on flight MS901")).toBe("/flights/book?flight=f1&cabin=ECONOMY&adults=2&children=0&infants=1");
    expect(linkHref("Flight details for MS901")).toBe("/flights/f1");
  });

  it("GEN-04: says no flights were found in friendly words", async () => {
    mockServerFetch.mockResolvedValue({ outbound: [] });
    await renderPage();
    expect(screen.getByRole("heading", { name: "No flights found" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Select/ })).not.toBeInTheDocument();
  });

  it("GEN-05: shows 10 flights a page and the page links keep the search", async () => {
    mockServerFetch.mockResolvedValue({ outbound: Array.from({ length: 12 }, (_, i) => flight(`f${i + 1}`, `MS${100 + i + 1}`)) });
    await renderPage({ ...ONE_WAY, page: "2" });
    const list = screen.getByRole("list", { name: "Flights" });
    expect(within(list).getAllByRole("article").map((a) => within(a).getByRole("heading").textContent)).toEqual([
      "EgyptAir MS111",
      "EgyptAir MS112",
    ]);
    const nav = screen.getByRole("navigation", { name: "Flights pages" });
    const previous = within(nav).getByRole("link", { name: "Previous page" }).getAttribute("href")!;
    expect(previous).toContain("departureAirport=CAI");
    expect(previous).not.toContain("page=");
  });

  it("FLT-12(a): a round trip shows outbound and return side by side; the return needs an outbound choice first", async () => {
    const back = flight("r1", "MS902", {
      departureAirport: DXB,
      arrivalAirport: CAI,
      departureTime: "2026-12-15T08:00:00.000Z",
      arrivalTime: "2026-12-15T11:00:00.000Z",
    });
    mockServerFetch.mockResolvedValue({ outbound: [flight("f1", "MS901")], return: [back] });
    const params = { ...ONE_WAY, returnDate: "2026-12-15" };
    await renderPage(params);

    expect(screen.getByRole("heading", { name: /Outbound flights/ })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /Return flights/ })).toBeInTheDocument();
    expect(within(screen.getByRole("list", { name: "Return flights" })).getAllByText("Choose your outbound flight first.")).toHaveLength(2);

    const choose = new URLSearchParams(linkHref("Choose Economy on outbound flight MS901")!.split("?")[1]);
    expect(choose.get("out")).toBe("f1");
    expect(choose.get("cabin")).toBe("ECONOMY");
    expect(choose.get("returnDate")).toBe("2026-12-15");
  });

  it("FLT-12(a): after the outbound choice, a return flight in the same cabin goes to booking with both flights", async () => {
    const back = flight("r1", "MS902", {
      departureAirport: DXB,
      arrivalAirport: CAI,
      departureTime: "2026-12-15T08:00:00.000Z",
      arrivalTime: "2026-12-15T11:00:00.000Z",
    });
    const tooEarly = flight("r2", "MS904", { departureAirport: DXB, arrivalAirport: CAI, departureTime: "2026-12-10T10:00:00.000Z" });
    mockServerFetch.mockResolvedValue({ outbound: [flight("f1", "MS901")], return: [back, tooEarly] });
    await renderPage({ ...ONE_WAY, returnDate: "2026-12-15", out: "f1", cabin: "ECONOMY" });

    expect(screen.getByRole("status")).toHaveTextContent("Outbound chosen: flight MS901, Economy.");
    expect(screen.getByText("Chosen")).toBeInTheDocument();
    expect(linkHref("Choose Economy on return flight MS902 and continue")).toBe(
      "/flights/book?flight=f1&cabin=ECONOMY&return=r1&adults=2&children=0&infants=1",
    );
    expect(screen.getAllByText("Not the Economy cabin you chose.")).toHaveLength(2);
    expect(screen.getByText("Leaves before your outbound flight lands.")).toBeInTheDocument();
  });

  it("ignores an outbound choice that is no longer in the results", async () => {
    mockServerFetch.mockResolvedValue({ outbound: [flight("f1", "MS901")], return: [] });
    await renderPage({ ...ONE_WAY, returnDate: "2026-12-15", out: "gone", cabin: "ECONOMY" });
    expect(screen.getByText(/choose an outbound flight and cabin\./)).toBeInTheDocument();
    expect(screen.queryByText("Chosen")).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "No flights found" })).toBeInTheDocument();
  });

  it("FLT-15: shows the backend's min > max error and keeps the form", async () => {
    mockServerFetch.mockRejectedValue(new ApiError(400, "minPrice cannot be greater than maxPrice"));
    await renderPage({ ...ONE_WAY, minPrice: "500", maxPrice: "100" });
    expect(screen.getByRole("alert")).toHaveTextContent("minPrice cannot be greater than maxPrice. Please change the search and try again.");
    expect(screen.getByText("search form")).toBeInTheDocument();
  });

  it("GEN-02: gives backend field errors to the form", async () => {
    mockServerFetch.mockRejectedValue(new ApiError(400, "Validation failed", { adults: ["adults must not be greater than 9"] }));
    await renderPage();
    expect(screen.getByText(/with errors .*adults must not be greater than 9/)).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent("Please fix the highlighted fields and search again.");
  });

  it("shows a retry when the backend cannot be reached", async () => {
    mockServerFetch.mockRejectedValue(new ApiError(503, "Service unavailable"));
    await renderPage();
    expect(screen.getByRole("heading", { name: "We couldn't search flights" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Try again" })).toHaveAttribute("href", expect.stringContaining("departureAirport=CAI"));
  });
});
