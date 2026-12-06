import { render, screen, within } from "@testing-library/react";

import { ApiError } from "@/lib/api";
import { serverFetch } from "@/lib/api/server";

import HotelReservationsPage from "./page";

jest.mock("@/lib/api/server", () => ({ serverFetch: jest.fn() }));
jest.mock("@/components/auth", () => ({ SessionRecovery: () => <p>session recovery</p> }));
const mockServerFetch = serverFetch as jest.MockedFunction<typeof serverFetch>;

const ME = { id: "u1", role: "moderator", providerType: "hotel", providerId: "hotel-1" };
const reservation = (id: string, extra: object = {}) => ({
  id,
  bookingReference: "HTL-7K3M9Q",
  guest: { id: "g1", name: "Sara Mohamed", email: "sara@example.com" },
  checkIn: "2026-12-20",
  checkOut: "2026-12-23",
  roomCount: 2,
  totalPrice: 1250.5,
  status: "CONFIRMED",
  ...extra,
});
const PAGE = (items: object[], extra: object = {}) => ({
  items,
  total: items.length,
  page: 1,
  pageSize: 10,
  totalPages: 1,
  ...extra,
});

function routes(map: Record<string, unknown>) {
  mockServerFetch.mockImplementation(async (path: string) => {
    const value = map[path];
    if (value === undefined) throw new Error(`unexpected ${path}`);
    if (value instanceof Error) throw value;
    return value as never;
  });
}

async function renderPage(search: Record<string, string> = {}) {
  render(await HotelReservationsPage({ searchParams: Promise.resolve(search) }));
}

beforeEach(() => mockServerFetch.mockReset());

describe("/hotel/reservations page (HTL-22)", () => {
  it("lists each reservation with guest, dates, status, rooms, reference and total", async () => {
    routes({
      "/auth/me": ME,
      "/hotels/hotel-1/reservations?page=1": PAGE([
        reservation("b1"),
        reservation("b2", {
          guest: { id: "g2", name: null, email: null },
          bookingReference: null,
          roomCount: 1,
          status: "CANCELLED",
        }),
      ]),
    });
    await renderPage();

    const items = within(screen.getByRole("list", { name: "Reservations" })).getAllByRole("listitem");
    expect(items).toHaveLength(2);
    expect(within(items[0]).getByText("Sara Mohamed")).toBeInTheDocument();
    expect(within(items[0]).getByText("20 Dec 2026")).toBeInTheDocument();
    expect(within(items[0]).getByText("23 Dec 2026")).toBeInTheDocument();
    expect(within(items[0]).getByText("sara@example.com")).toBeInTheDocument();
    expect(within(items[0]).getByText("2 rooms")).toBeInTheDocument();
    expect(within(items[0]).getByText("HTL-7K3M9Q")).toBeInTheDocument();
    expect(within(items[0]).getByText("USD 1,250.50")).toBeInTheDocument();
    expect(within(items[0]).getByText("Confirmed")).toBeInTheDocument();
    // A guest without a name or email, and no reference, still shows a row.
    expect(within(items[1]).getByText("Guest")).toBeInTheDocument();
    expect(within(items[1]).getByText("1 room")).toBeInTheDocument();
    expect(within(items[1]).getByText("Cancelled")).toBeInTheDocument();
    expect(within(items[1]).getAllByText("—")).toHaveLength(2);
    expect(screen.getByText("2 reservations")).toBeInTheDocument();
  });

  it("asks the backend for the chosen page and status, and marks the active filter", async () => {
    routes({
      "/auth/me": ME,
      "/hotels/hotel-1/reservations?page=2&status=CANCELLED": PAGE([reservation("b3", { status: "CANCELLED" })], {
        page: 2,
        total: 11,
        totalPages: 2,
      }),
    });
    await renderPage({ page: "2", status: "CANCELLED" });

    expect(mockServerFetch).toHaveBeenCalledWith("/hotels/hotel-1/reservations?page=2&status=CANCELLED");
    const filters = screen.getByRole("navigation", { name: "Filter by status" });
    expect(within(filters).getByRole("link", { name: "Cancelled" })).toHaveAttribute("aria-current", "page");
    expect(within(filters).getByRole("link", { name: "All" })).not.toHaveAttribute("aria-current");
    expect(within(filters).getByRole("link", { name: "Confirmed" })).toHaveAttribute(
      "href",
      "/hotel/reservations?status=CONFIRMED",
    );
  });

  it("ignores a status the backend doesn't accept instead of sending it", async () => {
    routes({ "/auth/me": ME, "/hotels/hotel-1/reservations?page=1": PAGE([reservation("b1")]) });
    await renderPage({ status: "PENDING_PAYMENT" });
    expect(mockServerFetch).toHaveBeenCalledWith("/hotels/hotel-1/reservations?page=1");
  });

  it("links pagination pages that keep the status filter (GEN-05)", async () => {
    routes({
      "/auth/me": ME,
      "/hotels/hotel-1/reservations?page=1&status=CONFIRMED": PAGE([reservation("b1")], { total: 12, totalPages: 2 }),
    });
    await renderPage({ status: "CONFIRMED" });
    const pages = screen.getByRole("navigation", { name: "Reservation pages" });
    expect(within(pages).getByRole("link", { name: /2/ })).toHaveAttribute(
      "href",
      "/hotel/reservations?status=CONFIRMED&page=2",
    );
  });

  it("shows an empty state, with a way back to all reservations when a filter is on", async () => {
    routes({ "/auth/me": ME, "/hotels/hotel-1/reservations?page=1": PAGE([]) });
    await renderPage();
    expect(screen.getByText("No reservations yet")).toBeInTheDocument();

    routes({ "/auth/me": ME, "/hotels/hotel-1/reservations?page=1&status=COMPLETED": PAGE([]) });
    render(await HotelReservationsPage({ searchParams: Promise.resolve({ status: "COMPLETED" }) }));
    expect(screen.getByText("No reservations with this status")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Show all reservations" })).toHaveAttribute("href", "/hotel/reservations");
  });

  it("explains when the account has no hotel, without loading reservations", async () => {
    routes({ "/auth/me": { ...ME, providerType: null, providerId: null } });
    await renderPage();
    expect(screen.getByText("No hotel is linked to your account")).toBeInTheDocument();
    expect(mockServerFetch).toHaveBeenCalledTimes(1);
  });

  it("shows session recovery on 401", async () => {
    routes({ "/auth/me": new ApiError(401, "Unauthorized") });
    await renderPage();
    expect(screen.getByText("session recovery")).toBeInTheDocument();
  });

  it.each([
    [403, "You can only manage your assigned hotel"],
    [404, "Hotel not found"],
    [400, "Validation failed"],
  ])("shows the backend message for a %i without re-throwing", async (status, message) => {
    routes({ "/auth/me": ME, "/hotels/hotel-1/reservations?page=1": new ApiError(status, message) });
    await renderPage();
    expect(screen.getByText("We couldn't load your reservations")).toBeInTheDocument();
    expect(screen.getByText(message)).toBeInTheDocument();
  });
});
