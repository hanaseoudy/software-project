import { fireEvent, render, screen, within } from "@testing-library/react";

import { ApiError } from "@/lib/api";
import { serverFetch } from "@/lib/api/server";

import type { ReservationGroup } from "./reservations-data";
import { ReservationsView } from "./reservations-view";

jest.mock("@/lib/api/server", () => ({ serverFetch: jest.fn() }));
jest.mock("@/components/auth", () => ({ SessionRecovery: () => <p>session recovery</p> }));

const mockServerFetch = serverFetch as jest.MockedFunction<typeof serverFetch>;

// One item of GET /api/hotel-bookings (backend ReservationSummaryDto), fictional data.
// HTL-16: total = sum over rooms of nights x price per night = 3 x 100 + 3 x 120 = 660.
const reservation = (id: string, extra: object = {}) => ({
  id,
  bookingReference: `HTL-${id.toUpperCase().padEnd(6, "A")}`,
  hotel: { id: "h1", name: "Nile View Hotel", address: "1 Example Street" },
  rooms: [
    { roomId: "a", roomNumber: "101", type: "Deluxe", pricePerNight: 100, adults: 2, children: 1 },
    { roomId: "b", roomNumber: "102", type: "Standard", pricePerNight: 120, adults: 1, children: 0 },
  ],
  checkIn: "2026-12-20",
  checkOut: "2026-12-23",
  nights: 3,
  adults: 3,
  children: 1,
  totalPrice: 660,
  currency: "USD",
  status: "CONFIRMED",
  ...extra,
});
const COUNTS = { upcoming: 2, past: 5, cancelled: 1 };
// The backend's page shape (MyReservationsPageDto).
const page = (items: object[], extra: object = {}) => ({
  items,
  total: items.length,
  page: 1,
  pageSize: 10,
  totalPages: items.length > 0 ? 1 : 0,
  group: "upcoming",
  counts: COUNTS,
  ...extra,
});

function answer(value: unknown) {
  mockServerFetch.mockImplementation(async () => {
    if (value instanceof Error) throw value;
    return value as never;
  });
}

async function renderView(group: ReservationGroup = "upcoming", pageNumber = 1) {
  render(await ReservationsView({ group, page: pageNumber }));
}

const list = () => screen.getByRole("list", { name: /hotel reservations$/ });
const tab = (name: RegExp) => screen.getByRole("tab", { name });

beforeEach(() => mockServerFetch.mockReset());

describe("ReservationsView (HTL-20, GEN-05)", () => {
  it.each([
    ["upcoming", 1, "/hotel-bookings?group=upcoming&page=1"],
    ["past", 1, "/hotel-bookings?group=past&page=1"],
    ["cancelled", 1, "/hotel-bookings?group=cancelled&page=1"],
    ["cancelled", 4, "/hotel-bookings?group=cancelled&page=4"],
  ] as const)("HTL-20: the %s tab, page %i, asks the backend for exactly that group and page", async (group, n, path) => {
    answer(page([], { group }));
    await renderView(group, n);
    // Only the path: serverFetch's defaults forward the login cookie and use cache "no-store"
    // (proven in src/lib/api/server.test.ts).
    expect(mockServerFetch).toHaveBeenCalledTimes(1);
    expect(mockServerFetch).toHaveBeenCalledWith(path);
  });

  it("HTL-20: tabs in order with the backend's counts; the selected tab labels the panel", async () => {
    answer(page([reservation("r1")]));
    await renderView();

    expect(screen.getByRole("tablist", { name: "Hotel reservation groups" })).toBeInTheDocument();
    expect(screen.getAllByRole("tab").map((t) => t.textContent)).toEqual(["Upcoming(2)", "Past(5)", "Cancelled(1)"]);
    expect(tab(/^Upcoming/)).toHaveAttribute("aria-selected", "true");
    expect(tab(/^Past/)).toHaveAttribute("aria-selected", "false");
    expect(tab(/^Cancelled/)).toHaveAttribute("aria-selected", "false");
    const panel = screen.getByRole("tabpanel", { name: /^Upcoming/ });
    for (const t of screen.getAllByRole("tab")) expect(t).toHaveAttribute("aria-controls", panel.id);
    expect(within(panel).getByRole("list")).toBeInTheDocument();
  });

  it("HTL-20: each card shows reference, hotel, rooms, dates, guests, total and status, and links to the details", async () => {
    answer(page([reservation("r1")]));
    await renderView();

    const item = within(list()).getByRole("listitem");
    expect(within(item).getByRole("heading", { name: "Nile View Hotel" })).toBeInTheDocument();
    expect(item).toHaveTextContent("Reference HTL-R1AAAA");
    expect(item).toHaveTextContent("DatesSun 20 Dec 2026 to Wed 23 Dec 2026 · 3 nights");
    expect(item).toHaveTextContent("2 RoomsRoom 101 · Deluxe, Room 102 · Standard");
    expect(item).toHaveTextContent("Guests3 adults, 1 child");
    // PAY-04: "USD 660.00".
    expect(item).toHaveTextContent("TotalUSD 660.00");
    expect(within(item).getByText("Confirmed")).toBeInTheDocument();
    expect(within(item).getByRole("link", { name: "View details of reservation HTL-R1AAAA" })).toHaveAttribute(
      "href",
      "/bookings/hotels/r1",
    );
  });

  it("renders exactly the reservations the backend returned, in its order", async () => {
    answer(page([reservation("r2"), reservation("r1"), reservation("r3")], { group: "past", total: 3 }));
    await renderView("past");

    expect(list()).toHaveAccessibleName("Past hotel reservations");
    expect(within(list()).getAllByRole("link").map((l) => l.getAttribute("href"))).toEqual([
      "/bookings/hotels/r2",
      "/bookings/hotels/r1",
      "/bookings/hotels/r3",
    ]);
  });

  it("GEN-11: shows each reservation's status with the shared badge", async () => {
    answer(page([reservation("c1", { status: "COMPLETED" }), reservation("c2", { status: "CANCELLED" })], { total: 2 }));
    await renderView();

    const [first, second] = within(list()).getAllByRole("listitem");
    expect(within(first).getByText("Completed")).toBeInTheDocument();
    expect(within(second).getByText("Cancelled")).toBeInTheDocument();
  });

  it("a reservation without its reference yet, or without hotel and room details, still renders", async () => {
    answer(
      page([
        reservation("r9", {
          bookingReference: null,
          hotel: { id: "h1", name: null, address: null },
          rooms: [{ roomId: "a", roomNumber: null, type: null, pricePerNight: 100, adults: 1, children: 0 }],
          adults: 1,
          children: 0,
        }),
      ]),
    );
    await renderView();

    const item = within(list()).getByRole("listitem");
    expect(item).toHaveTextContent("Reference not ready yet");
    expect(within(item).getByRole("heading", { name: "Hotel" })).toBeInTheDocument();
    expect(item).toHaveTextContent("1 RoomRoom");
    expect(item).toHaveTextContent("Guests1 adult");
    expect(within(item).getByRole("link", { name: "View details of reservation at Hotel" })).toHaveAttribute(
      "href",
      "/bookings/hotels/r9",
    );
  });

  describe("GEN-05 pagination (page size 10)", () => {
    const ten = Array.from({ length: 10 }, (_, i) => reservation(`p${i}`));

    it("no page controls when everything fits on one page", async () => {
      answer(page(ten, { total: 10, totalPages: 1 }));
      await renderView();
      expect(within(list()).getAllByRole("listitem")).toHaveLength(10);
      expect(screen.queryByRole("navigation")).not.toBeInTheDocument();
    });

    it("page controls with more than one page; links keep the tab and change the page", async () => {
      answer(page(ten, { group: "cancelled", total: 11, totalPages: 2 }));
      await renderView("cancelled");

      const nav = screen.getByRole("navigation", { name: "Cancelled hotel reservation pages" });
      expect(within(nav).getByRole("link", { name: "Next page" })).toHaveAttribute(
        "href",
        "/bookings/hotels?tab=cancelled&page=2",
      );
      expect(within(nav).getByText("1")).toHaveAttribute("aria-current", "page");
    });

    it("on a middle page, Previous and Next point to the neighbouring pages (page 1 has no ?page=)", async () => {
      answer(page(ten, { page: 2, total: 25, totalPages: 3 }));
      await renderView("upcoming", 2);

      const nav = screen.getByRole("navigation", { name: "Upcoming hotel reservation pages" });
      expect(within(nav).getByRole("link", { name: "Previous page" })).toHaveAttribute("href", "/bookings/hotels");
      expect(within(nav).getByRole("link", { name: "Next page" })).toHaveAttribute("href", "/bookings/hotels?page=3");
    });

    it("changing tab resets the page: every tab links to page 1 of its group", async () => {
      answer(page(ten, { group: "past", page: 3, total: 30, totalPages: 3 }));
      await renderView("past", 3);

      expect(tab(/^Upcoming/)).toHaveAttribute("href", "/bookings/hotels");
      expect(tab(/^Past/)).toHaveAttribute("href", "/bookings/hotels?tab=past");
      expect(tab(/^Cancelled/)).toHaveAttribute("href", "/bookings/hotels?tab=cancelled");
    });

    it("a page past the end explains it and links back to the first page (no crash, no tab empty message)", async () => {
      answer(page([], { group: "past", page: 9, total: 25, totalPages: 3 }));
      await renderView("past", 9);

      expect(screen.getByRole("heading", { name: "There are no reservations on this page" })).toBeInTheDocument();
      expect(screen.getByText("This tab has 3 pages of reservations.")).toBeInTheDocument();
      expect(screen.getByRole("link", { name: "Go to the first page" })).toHaveAttribute("href", "/bookings/hotels?tab=past");
      expect(screen.queryByText("No past hotel stays")).not.toBeInTheDocument();
    });
  });

  it.each([
    ["upcoming", "No upcoming hotel stays"],
    ["past", "No past hotel stays"],
    ["cancelled", "No cancelled reservations"],
  ] as const)("GEN-04: an empty %s tab shows its own message and a way to search hotels", async (group, title) => {
    answer(page([], { group, counts: { upcoming: 0, past: 0, cancelled: 0 } }));
    await renderView(group);

    expect(screen.getByRole("heading", { name: title })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Search hotels" })).toHaveAttribute("href", "/hotels");
    expect(screen.queryByRole("list")).not.toBeInTheDocument();
    expect(screen.queryByRole("navigation")).not.toBeInTheDocument();
  });

  it("accessibility: only the selected tab is in the Tab order; arrows, Home and End move the focus", async () => {
    answer(page([reservation("r1")], { group: "past" }));
    await renderView("past");

    expect(tab(/^Past/)).toHaveAttribute("tabindex", "0");
    expect(tab(/^Upcoming/)).toHaveAttribute("tabindex", "-1");
    tab(/^Past/).focus();
    fireEvent.keyDown(tab(/^Past/), { key: "ArrowRight" });
    expect(tab(/^Cancelled/)).toHaveFocus();
    fireEvent.keyDown(tab(/^Cancelled/), { key: "ArrowRight" });
    expect(tab(/^Upcoming/)).toHaveFocus();
    fireEvent.keyDown(tab(/^Upcoming/), { key: "ArrowLeft" });
    expect(tab(/^Cancelled/)).toHaveFocus();
    fireEvent.keyDown(tab(/^Cancelled/), { key: "Home" });
    expect(tab(/^Upcoming/)).toHaveFocus();
    fireEvent.keyDown(tab(/^Upcoming/), { key: "End" });
    expect(tab(/^Cancelled/)).toHaveFocus();
    expect(tab(/^Past/)).toHaveAttribute("aria-selected", "true");
  });

  it("ACC-04: an expired session (401) renders the session recovery instead of re-throwing", async () => {
    answer(new ApiError(401, "Please log in to continue."));
    await expect(renderView()).resolves.toBeUndefined();
    expect(screen.getByText("session recovery")).toBeInTheDocument();
  });

  it.each([
    [500, "Something went wrong on our side. Please try again later."],
    [0, "We couldn't reach the server. Check your connection and try again."],
    [403, "You do not have permission to perform this action"],
  ])("GEN-16: a %i error keeps the tabs and shows the message with 'Try again' on the same tab and page", async (status, message) => {
    answer(new ApiError(status, message));
    await renderView("cancelled", 2);

    expect(screen.getAllByRole("tab").map((t) => t.textContent)).toEqual(["Upcoming", "Past", "Cancelled"]);
    const panel = screen.getByRole("tabpanel", { name: "Cancelled" });
    const alert = within(panel).getByRole("alert");
    expect(alert).toHaveTextContent("We couldn't load your hotel reservations");
    expect(alert).toHaveTextContent(message);
    expect(within(panel).getByRole("link", { name: /Try again/ })).toHaveAttribute(
      "href",
      "/bookings/hotels?tab=cancelled&page=2",
    );
    expect(screen.queryByRole("list")).not.toBeInTheDocument();
  });
});
