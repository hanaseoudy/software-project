import { fireEvent, render, screen, within } from "@testing-library/react";

import { ApiError } from "@/lib/api";
import { serverFetch } from "@/lib/api/server";

import AdminBookingsPage from "./page";

jest.mock("@/lib/api/server", () => ({ serverFetch: jest.fn() }));
jest.mock("@/components/auth", () => ({ SessionRecovery: () => <p>session recovery</p> }));
const push = jest.fn();
jest.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));

const mockServerFetch = serverFetch as jest.MockedFunction<typeof serverFetch>;

const FLIGHT = {
  type: "flight",
  id: "f1",
  reference: "FLT-7K3M9QXA",
  user: { id: "u1", name: "Mariam Test", email: "mariam@example.com" },
  provider: "EgyptAir",
  startDate: "2026-12-05T10:00:00.000Z",
  endDate: "2026-12-05T13:00:00.000Z",
  amount: 120,
  currency: "USD",
  status: "CONFIRMED",
  createdAt: "2026-11-18T00:32:09.142Z",
};
const HOTEL = {
  type: "hotel",
  id: "h1",
  reference: null,
  user: null,
  provider: "Nile Palace",
  startDate: "2026-12-20T00:00:00.000Z",
  endDate: "2026-12-23T00:00:00.000Z",
  amount: 640,
  currency: "USD",
  status: "PENDING_PAYMENT",
  createdAt: "2026-11-20T09:00:00.000Z",
};
const PAGE = (items: object[], extra: object = {}) => ({ items, total: items.length, page: 1, pageSize: 10, totalPages: 1, ...extra });

async function renderPage(search: Record<string, string> = {}) {
  render(await AdminBookingsPage({ searchParams: Promise.resolve(search) }));
}

beforeEach(() => {
  mockServerFetch.mockReset();
  push.mockReset();
});

describe("/admin/system/bookings page (ACC-17)", () => {
  it("lists reference, user, provider, dates, amount and status, read-only", async () => {
    mockServerFetch.mockResolvedValue(PAGE([FLIGHT, HOTEL]));
    await renderPage();

    expect(mockServerFetch).toHaveBeenCalledWith("/admin/bookings?page=1");
    expect(screen.getByText("2 bookings")).toBeInTheDocument();
    const [flight, hotel] = within(screen.getByRole("list", { name: "Bookings" })).getAllByRole("listitem");

    expect(within(flight).getByRole("heading", { name: "Flight · FLT-7K3M9QXA" })).toBeInTheDocument();
    expect(within(flight).getByText("Mariam Test (mariam@example.com)")).toBeInTheDocument();
    expect(within(flight).getByText("EgyptAir")).toBeInTheDocument();
    expect(within(flight).getByText("5 Dec 2026")).toBeInTheDocument();
    expect(within(flight).getByText("USD 120.00")).toBeInTheDocument();
    expect(within(flight).getByText("Confirmed")).toBeInTheDocument();
    expect(within(flight).getByText("18 Nov 2026")).toBeInTheDocument();

    expect(within(hotel).getByRole("heading", { name: "Hotel · No reference yet" })).toBeInTheDocument();
    expect(within(hotel).getByText("Deleted account")).toBeInTheDocument();
    expect(within(hotel).getByText("20 Dec 2026 – 23 Dec 2026")).toBeInTheDocument();
    expect(within(hotel).getByText("USD 640.00")).toBeInTheDocument();
    expect(within(hotel).getByText("Pending Payment")).toBeInTheDocument();

    // read-only: the only buttons belong to the filter form
    expect(screen.getAllByRole("button").map((b) => b.textContent)).toEqual(["Show bookings"]);
  });

  it("sends the URL filters to the backend, fills the form and keeps them in the page links (GEN-05)", async () => {
    mockServerFetch.mockResolvedValue(PAGE([FLIGHT], { page: 2, total: 25, totalPages: 3 }));
    await renderPage({ type: "flight", status: "CONFIRMED", from: "2026-11-01", to: "2026-11-30", page: "2" });

    expect(mockServerFetch).toHaveBeenCalledWith(
      "/admin/bookings?type=flight&status=CONFIRMED&from=2026-11-01&to=2026-11-30&page=2",
    );
    expect(screen.getByLabelText("Type")).toHaveValue("flight");
    expect(screen.getByLabelText("Status")).toHaveValue("CONFIRMED");
    expect(screen.getByLabelText("Booked from")).toHaveValue("2026-11-01");
    expect(screen.getByLabelText("Booked to")).toHaveValue("2026-11-30");
    const pages = screen.getByRole("navigation", { name: "Booking pages" });
    expect(within(pages).getByRole("link", { name: /3/ })).toHaveAttribute(
      "href",
      "/admin/system/bookings?type=flight&status=CONFIRMED&from=2026-11-01&to=2026-11-30&page=3",
    );
  });

  it("applying the filters goes to page 1 with them", async () => {
    mockServerFetch.mockResolvedValue(PAGE([FLIGHT], { page: 2, total: 25, totalPages: 3 }));
    await renderPage({ page: "2" });

    fireEvent.change(screen.getByLabelText("Type"), { target: { value: "hotel" } });
    fireEvent.change(screen.getByLabelText("Status"), { target: { value: "CANCELLED" } });
    fireEvent.change(screen.getByLabelText("Booked from"), { target: { value: "2026-11-01" } });
    fireEvent.click(screen.getByRole("button", { name: "Show bookings" }));
    expect(push).toHaveBeenCalledWith("/admin/system/bookings?type=hotel&status=CANCELLED&from=2026-11-01");
  });

  it("refuses an end date before the start date before sending", async () => {
    mockServerFetch.mockResolvedValue(PAGE([FLIGHT]));
    await renderPage();
    fireEvent.change(screen.getByLabelText("Booked from"), { target: { value: "2026-11-10" } });
    fireEvent.change(screen.getByLabelText("Booked to"), { target: { value: "2026-11-01" } });
    fireEvent.click(screen.getByRole("button", { name: "Show bookings" }));
    expect(screen.getByText("The end date cannot be before the start date.")).toBeInTheDocument();
    expect(push).not.toHaveBeenCalled();
  });

  it("shows the backend's 400 message next to the dates", async () => {
    mockServerFetch.mockRejectedValue(new ApiError(400, "From must not be after to"));
    await renderPage({ from: "2026-11-10", to: "2026-11-01" });
    expect(screen.getByText("From must not be after to")).toBeInTheDocument();
    expect(screen.getByLabelText("Booked to")).toHaveAttribute("aria-invalid", "true");
    expect(screen.queryByRole("list", { name: "Bookings" })).toBeNull();
  });

  it("shows an empty state with a way back to all bookings when nothing matches", async () => {
    mockServerFetch.mockResolvedValue(PAGE([], { totalPages: 0 }));
    await renderPage({ status: "EXPIRED" });
    expect(screen.getByText("No bookings match these filters")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Show all bookings" })).toHaveAttribute("href", "/admin/system/bookings");
  });

  it("shows session recovery on 401", async () => {
    mockServerFetch.mockRejectedValue(new ApiError(401, "Not authenticated"));
    await renderPage();
    expect(screen.getByText("session recovery")).toBeInTheDocument();
  });

  it("shows an error with 'Try again' for other errors", async () => {
    mockServerFetch.mockRejectedValue(new ApiError(500, "Internal server error"));
    await renderPage({ type: "hotel" });
    expect(screen.getByText("We couldn't load the bookings")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Try again" })).toHaveAttribute("href", "/admin/system/bookings?type=hotel");
  });
});
