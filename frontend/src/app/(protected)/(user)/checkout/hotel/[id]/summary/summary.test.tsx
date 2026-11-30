import { act, render, screen, within } from "@testing-library/react";

import { ApiError } from "@/lib/api";
import { serverFetch } from "@/lib/api/server";

import HotelCheckoutSummaryPage from "./page";
import { SummaryActions } from "./summary-actions";

jest.mock("@/lib/api/server", () => ({ serverFetch: jest.fn() }));
jest.mock("@/components/auth", () => ({ SessionRecovery: () => <p>session recovery</p> }));
let expire: (() => void) | undefined;
jest.mock("@/components/payments/hold-countdown", () => ({
  HoldCountdown: (props: { holdExpiresAt: string; bookingType: string; onExpire?: () => void }) => {
    expire = props.onExpire;
    return <p>countdown {props.bookingType} until {props.holdExpiresAt}</p>;
  },
}));
jest.mock("@/components/payments/policy-acceptance", () => ({
  PolicyAcceptance: (props: { bookingType: string; bookingId: string }) => (
    <p>
      policies {props.bookingType} {props.bookingId}
    </p>
  ),
}));
const mockServerFetch = serverFetch as jest.MockedFunction<typeof serverFetch>;

const HELD = {
  id: "r1",
  bookingReference: null,
  hotel: { id: "h1", name: "Nile View Hotel", address: "1 Corniche El Nil" },
  rooms: [
    { roomId: "a", roomNumber: "101", type: "Double", pricePerNight: 100, adults: 2, children: 1 },
    { roomId: "b", roomNumber: "102", type: "Single", pricePerNight: 120, adults: 1, children: 0 },
  ],
  checkIn: "2026-12-20",
  checkOut: "2026-12-23",
  nights: 3,
  adults: 3,
  children: 1,
  totalPrice: 660,
  currency: "USD",
  status: "PENDING_PAYMENT",
  holdExpiresAt: "2026-11-30T10:10:00.000Z",
};
const POLICIES = {
  bookingId: "r1",
  accepted: false,
  acceptedAt: null,
  policies: { bookingType: "hotel", hotel: { id: "h1", name: "Nile View Hotel" }, checkInTime: "15:00", checkOutTime: "11:00", cancellationPolicy: { tiers: [] } },
};

function backend(reservation: unknown, policies: unknown = POLICIES) {
  mockServerFetch.mockImplementation(async (path: string) => {
    if (path === "/hotel-bookings/r1") {
      if (reservation instanceof Error) throw reservation;
      return reservation;
    }
    if (path === "/bookings/hotel/r1/policies") {
      if (policies instanceof Error) throw policies;
      return policies;
    }
    throw new Error(`unexpected ${path}`);
  });
}

async function renderPage() {
  render(await HotelCheckoutSummaryPage({ params: Promise.resolve({ id: "r1" }) }));
}

beforeEach(() => {
  mockServerFetch.mockReset();
  expire = undefined;
});

describe("/checkout/hotel/[id]/summary (HTL-4)", () => {
  it("HTL-4: loads the reservation with GET /api/hotel-bookings/:id on the server", async () => {
    backend(HELD);
    await renderPage();
    expect(mockServerFetch).toHaveBeenCalledWith("/hotel-bookings/r1");
    expect(screen.getByRole("heading", { name: "Review your reservation" })).toBeInTheDocument();
  });

  it("HTL-4: shows the summary: hotel, rooms, dates, guests and total", async () => {
    backend(HELD);
    await renderPage();
    expect(screen.getByText("Nile View Hotel")).toBeInTheDocument();
    expect(screen.getByText("1 Corniche El Nil")).toBeInTheDocument();
    expect(screen.getByText("Length of stay").nextSibling).toHaveTextContent("3 nights");
    expect(screen.getByText("Guests").nextSibling).toHaveTextContent("3 adults, 1 child");
    const rooms = within(screen.getByRole("region", { name: "2 Rooms" })).getAllByRole("listitem");
    expect(rooms[0]).toHaveTextContent("Room 101 · Double");
    expect(rooms[0]).toHaveTextContent("2 adults, 1 child");
    expect(rooms[0]).toHaveTextContent("USD 100.00 per night");
    expect(rooms[1]).toHaveTextContent("Room 102 · Single");
    expect(screen.getByText("USD 660.00")).toBeInTheDocument();
  });

  it("HTL-09: shows the hotel's check-in and check-out times with the dates", async () => {
    backend(HELD);
    await renderPage();
    expect(mockServerFetch).toHaveBeenCalledWith("/bookings/hotel/r1/policies");
    expect(screen.getByText("Check-in").nextSibling).toHaveTextContent("Sun, 20 Dec 2026, from 15:00");
    expect(screen.getByText("Check-out").nextSibling).toHaveTextContent("Wed, 23 Dec 2026, by 11:00");
    expect(screen.queryByText(/could not be loaded here/)).not.toBeInTheDocument();
  });

  it("HTL-09: the dates still show when the policies cannot be loaded", async () => {
    backend(HELD, new ApiError(500, "boom"));
    await renderPage();
    expect(screen.getByText("Check-in").nextSibling).toHaveTextContent("Sun, 20 Dec 2026");
    expect(screen.getByText(/check-in and check-out times could not be loaded here/)).toBeInTheDocument();
    expect(screen.getByText("policies hotel r1")).toBeInTheDocument();
  });

  it("PAY-02 / HTL-18: shows the countdown from holdExpiresAt and the policy acceptance", async () => {
    backend(HELD);
    await renderPage();
    expect(screen.getByText("countdown hotel until 2026-11-30T10:10:00.000Z")).toBeInTheDocument();
    expect(screen.getByText("policies hotel r1")).toBeInTheDocument();
  });

  it("HTL-18: a reservation that is not found (expired hold, not mine) explains it and links back to search", async () => {
    backend(new ApiError(404, "Reservation not found"));
    await renderPage();
    expect(screen.getByRole("heading", { name: "This reservation is not available" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Back to hotel search" })).toHaveAttribute("href", "/hotels");
    expect(screen.queryByText(/policies hotel/)).not.toBeInTheDocument();
  });

  it("an already paid reservation is not offered for payment again", async () => {
    backend({ ...HELD, status: "CONFIRMED", holdExpiresAt: null });
    await renderPage();
    expect(screen.getByRole("heading", { name: "This reservation is already paid" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "View the reservation" })).toHaveAttribute("href", "/bookings/hotels/r1");
    expect(screen.queryByText(/policies hotel/)).not.toBeInTheDocument();
  });

  it("ACC-04: an expired session (401) renders the session recovery instead of re-throwing", async () => {
    backend(new ApiError(401, "Please log in to continue."));
    await expect(renderPage()).resolves.toBeUndefined();
    expect(screen.getByText("session recovery")).toBeInTheDocument();
  });

  it("GEN-16: a server error shows the message and a way to try again", async () => {
    backend(new ApiError(500, "Something went wrong on our side. Please try again later."));
    await renderPage();
    expect(screen.getByRole("alert")).toHaveTextContent("Something went wrong on our side. Please try again later.");
    expect(screen.getByRole("link", { name: /Try again/ })).toHaveAttribute("href", "/checkout/hotel/r1/summary");
  });
});

describe("SummaryActions (HTL-18, PAY-02)", () => {
  it("HTL-18: when the hold runs out, the policies and 'Continue to payment' are hidden", () => {
    render(<SummaryActions reservationId="r1" holdExpiresAt="2026-11-30T10:10:00.000Z" searchHref="/hotels" />);
    expect(screen.getByText("policies hotel r1")).toBeInTheDocument();
    expect(screen.getByText(/your rooms stay held until the timer ends/)).toBeInTheDocument();
    act(() => expire?.());
    expect(screen.queryByText("policies hotel r1")).not.toBeInTheDocument();
    expect(screen.queryByText(/your rooms stay held until the timer ends/)).not.toBeInTheDocument();
    expect(screen.getByText(/countdown hotel/)).toBeInTheDocument();
  });
});
