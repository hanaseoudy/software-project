import { render, screen, within } from "@testing-library/react";

import { ApiError } from "@/lib/api";
import { serverFetch } from "@/lib/api/server";

import type { BookingGroup } from "./bookings-data";
import { BookingsPanel } from "./bookings-panel";

jest.mock("@/lib/api/server", () => ({ serverFetch: jest.fn() }));
jest.mock("@/components/auth", () => ({ SessionRecovery: () => <p>session recovery</p> }));

const mockServerFetch = serverFetch as jest.MockedFunction<typeof serverFetch>;

// One item of GET /api/flight-bookings (backend FlightBookingsService.toCard), fictional data.
const CAI = { _id: "ap1", iataCode: "CAI", city: "Cairo", timezone: "Africa/Cairo" };
const DXB = { _id: "ap2", iataCode: "DXB", city: "Dubai", timezone: "Asia/Dubai" };
const card = (id: string, extra: object = {}) => ({
  id,
  bookingReference: `FLT-${id.toUpperCase().padEnd(8, "A")}`,
  status: "CONFIRMED",
  tripType: "ONE_WAY",
  date: "2026-12-05",
  cabinClass: "PREMIUM_ECONOMY",
  passengers: ["Test Traveller", "Sample Person"],
  totalPrice: 620,
  currency: "USD",
  outbound: {
    flightNumber: "MS777",
    airline: { _id: "al1", name: "EgyptAir", code: "MS", logoUrl: null },
    from: CAI,
    to: DXB,
    departureLocal: "2026-12-05T10:00",
    departureUtc: "2026-12-05T08:00:00.000Z",
    arrivalLocal: "2026-12-05T14:00",
    arrivalUtc: "2026-12-05T10:00:00.000Z",
  },
  ...extra,
});
// The backend's page shape: no totalPages.
const page = (items: object[], extra: object = {}) => ({ items, page: 1, pageSize: 10, total: items.length, ...extra });

function answer(value: unknown) {
  mockServerFetch.mockImplementation(async () => {
    if (value instanceof Error) throw value;
    return value as never;
  });
}

async function renderPanel(group: BookingGroup = "upcoming", pageNumber = 1) {
  render(await BookingsPanel({ group, page: pageNumber }));
}

const list = () => screen.getByRole("list", { name: /flight bookings$/ });

beforeEach(() => mockServerFetch.mockReset());

describe("BookingsPanel (FLT-25, GEN-05)", () => {
  it.each([
    ["upcoming", 1, "/flight-bookings?group=upcoming&page=1"],
    ["past", 1, "/flight-bookings?group=past&page=1"],
    ["cancelled", 1, "/flight-bookings?group=cancelled&page=1"],
    ["past", 3, "/flight-bookings?group=past&page=3"],
  ] as const)(
    "FLT-25: the %s tab, page %i, asks the backend for exactly that group and page",
    async (group, pageNumber, path) => {
      answer(page([]));
      await renderPanel(group, pageNumber);
      // Only the path: serverFetch's defaults forward the login cookie and use cache "no-store"
      // (proven in src/lib/api/server.test.ts).
      expect(mockServerFetch).toHaveBeenCalledTimes(1);
      expect(mockServerFetch).toHaveBeenCalledWith(path);
    },
  );

  it("FLT-25: each card shows reference, flight, date, passengers, cabin and status, and links to the details", async () => {
    answer(page([card("b1")]));
    await renderPanel();

    const item = within(list()).getByRole("listitem");
    expect(within(item).getByRole("heading", { name: "Cairo (CAI) to Dubai (DXB)" })).toBeInTheDocument();
    expect(item).toHaveTextContent("Reference FLT-B1AAAAAA");
    expect(item).toHaveTextContent("One way · Premium economy");
    expect(item).toHaveTextContent("EgyptAir MS777, Cairo (CAI) to Dubai (DXB)");
    // GEN-06: departure in the departure airport's time zone (Cairo, UTC+2).
    expect(item).toHaveTextContent("Departs Sat 5 Dec 2026, 10:00 GMT+2");
    expect(item).toHaveTextContent("2 passengers");
    expect(item).toHaveTextContent("Test Traveller, Sample Person");
    expect(within(item).getByText("Confirmed")).toBeInTheDocument();
    expect(within(item).getByRole("link", { name: "View details of booking FLT-B1AAAAAA" })).toHaveAttribute(
      "href",
      "/bookings/flights/b1",
    );
  });

  it("renders exactly the bookings the backend returned, in its order, with its total", async () => {
    answer(page([card("b2"), card("b1"), card("b3")], { total: 3 }));
    await renderPanel("past");

    expect(screen.getByText("3 bookings")).toBeInTheDocument();
    expect(within(list()).getAllByRole("link").map((l) => l.getAttribute("href"))).toEqual([
      "/bookings/flights/b2",
      "/bookings/flights/b1",
      "/bookings/flights/b3",
    ]);
    expect(list()).toHaveAccessibleName("Past flight bookings");
  });

  it("a round trip shows both flights; a booking still without its reference says so", async () => {
    const back = { ...card("x").outbound, flightNumber: "MS778", from: DXB, to: CAI, departureUtc: "2026-12-12T09:00:00.000Z" };
    answer(page([card("b4", { tripType: "ROUND_TRIP", bookingReference: undefined, return: back })]));
    await renderPanel();

    const item = within(list()).getByRole("listitem");
    expect(item).toHaveTextContent("Round trip");
    expect(item).toHaveTextContent("OutboundEgyptAir MS777, Cairo (CAI) to Dubai (DXB)");
    // Dubai is UTC+4.
    expect(item).toHaveTextContent("ReturnEgyptAir MS778, Dubai (DXB) to Cairo (CAI)Departs Sat 12 Dec 2026, 13:00 GMT+4");
    expect(item).toHaveTextContent("Reference not ready yet");
    expect(within(item).getByRole("link", { name: "View details of booking to Dubai (DXB)" })).toHaveAttribute(
      "href",
      "/bookings/flights/b4",
    );
  });

  it("GEN-11: shows each booking's status with the shared badge", async () => {
    answer(page([card("c1", { status: "CANCELLED" }), card("c2", { status: "COMPLETED" })], { total: 2 }));
    await renderPanel("cancelled");

    const [first, second] = within(list()).getAllByRole("listitem");
    expect(within(first).getByText("Cancelled")).toBeInTheDocument();
    expect(within(second).getByText("Completed")).toBeInTheDocument();
  });

  it("does not crash when an airline or airport is missing", async () => {
    answer(page([card("b5", { outbound: { ...card("x").outbound, airline: null, from: null } })]));
    await renderPanel();

    const item = within(list()).getByRole("listitem");
    expect(item).toHaveTextContent("MS777, Unknown airport to Dubai (DXB)");
    expect(item).not.toHaveTextContent("Departs");
  });

  describe("GEN-05 pagination (page size 10)", () => {
    const ten = Array.from({ length: 10 }, (_, i) => card(`p${i}`));

    it("no page controls when everything fits on one page (exactly 10 bookings)", async () => {
      answer(page(ten, { total: 10 }));
      await renderPanel();
      expect(within(list()).getAllByRole("listitem")).toHaveLength(10);
      expect(screen.queryByRole("navigation")).not.toBeInTheDocument();
    });

    it("page controls appear from the 11th booking, with links that keep the tab and change the page", async () => {
      answer(page(ten, { total: 11 }));
      await renderPanel("cancelled");

      const nav = screen.getByRole("navigation", { name: "Cancelled flight booking pages" });
      expect(within(nav).getByRole("link", { name: "Next page" })).toHaveAttribute(
        "href",
        "/bookings/flights?tab=cancelled&page=2",
      );
      expect(within(nav).getByRole("link", { name: "Page 2" })).toHaveAttribute("href", "/bookings/flights?tab=cancelled&page=2");
      expect(within(nav).getByText("1")).toHaveAttribute("aria-current", "page");
    });

    it("on a middle page, Previous and Next point to the neighbouring pages (page 1 has no ?page=)", async () => {
      answer(page(ten, { page: 2, total: 25 }));
      await renderPanel("upcoming", 2);

      const nav = screen.getByRole("navigation", { name: "Upcoming flight booking pages" });
      expect(within(nav).getByRole("link", { name: "Previous page" })).toHaveAttribute("href", "/bookings/flights");
      expect(within(nav).getByRole("link", { name: "Next page" })).toHaveAttribute("href", "/bookings/flights?page=3");
      expect(within(nav).getByRole("link", { name: "Page 3" })).toHaveAttribute("href", "/bookings/flights?page=3");
      expect(within(nav).queryByRole("link", { name: "Page 4" })).not.toBeInTheDocument();
    });

    it("a page past the end explains it and links back to the first page (no crash, no tab empty message)", async () => {
      answer(page([], { page: 9, total: 25 }));
      await renderPanel("past", 9);

      expect(screen.getByRole("heading", { name: "There are no bookings on this page" })).toBeInTheDocument();
      expect(screen.getByText("This tab has 3 pages of bookings.")).toBeInTheDocument();
      expect(screen.getByRole("link", { name: "Go to the first page" })).toHaveAttribute("href", "/bookings/flights?tab=past");
      expect(screen.queryByText("No past flights")).not.toBeInTheDocument();
    });
  });

  it.each([
    ["upcoming", "No upcoming flights"],
    ["past", "No past flights"],
    ["cancelled", "No cancelled flights"],
  ] as const)("GEN-04: an empty %s tab shows its own message and a way to search flights", async (group, title) => {
    answer(page([]));
    await renderPanel(group);

    expect(screen.getByRole("heading", { name: title })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Search flights" })).toHaveAttribute("href", "/flights");
    expect(screen.queryByRole("list")).not.toBeInTheDocument();
    expect(screen.queryByRole("navigation")).not.toBeInTheDocument();
  });

  it("ACC-04: an expired session (401) renders the session recovery instead of re-throwing", async () => {
    answer(new ApiError(401, "Please log in to continue."));
    await expect(renderPanel()).resolves.toBeUndefined();
    expect(screen.getByText("session recovery")).toBeInTheDocument();
  });

  it.each([
    [500, "Something went wrong on our side. Please try again later."],
    [0, "We couldn't reach the server. Check your connection and try again."],
    [403, "You do not have permission to perform this action"],
  ])("GEN-16: a %i error shows the message and 'Try again' reloads the same tab and page", async (status, message) => {
    answer(new ApiError(status, message));
    await renderPanel("past", 2);

    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent("We couldn't load your flight bookings");
    expect(alert).toHaveTextContent(message);
    expect(screen.getByRole("link", { name: /Try again/ })).toHaveAttribute("href", "/bookings/flights?tab=past&page=2");
    expect(screen.queryByRole("list")).not.toBeInTheDocument();
  });
});
