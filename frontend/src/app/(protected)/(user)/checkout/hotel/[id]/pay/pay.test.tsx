import { act, render, screen } from "@testing-library/react";

import { ApiError } from "@/lib/api";
import { serverFetch } from "@/lib/api/server";

import HotelCheckoutPayPage from "./page";
import { PayActions } from "./pay-actions";

jest.mock("@/lib/api/server", () => ({ serverFetch: jest.fn() }));
jest.mock("@/components/auth", () => ({ SessionRecovery: () => <p>session recovery</p> }));
let expire: (() => void) | undefined;
jest.mock("@/components/payments/hold-countdown", () => ({
  HoldCountdown: (props: { holdExpiresAt: string; bookingType: string; searchHref?: string; onExpire?: () => void }) => {
    expire = props.onExpire;
    return (
      <p>
        countdown {props.bookingType} until {props.holdExpiresAt} back to {props.searchHref}
      </p>
    );
  },
}));
jest.mock("@/components/payments/stripe-card-form", () => ({
  StripeCardForm: (props: { bookingType: string; bookingId: string }) => (
    <p>
      card form {props.bookingType} {props.bookingId}
    </p>
  ),
}));
const mockServerFetch = serverFetch as jest.MockedFunction<typeof serverFetch>;

const HELD = {
  id: "r1",
  hotel: { id: "h1", name: "Nile View Hotel", address: "1 Corniche" },
  rooms: [{ roomId: "a" }, { roomId: "b" }],
  checkIn: "2026-12-20",
  checkOut: "2026-12-23",
  nights: 3,
  adults: 3,
  children: 1,
  totalPrice: 660,
  currency: "USD",
  status: "PENDING_PAYMENT",
  holdExpiresAt: "2026-11-30T10:10:00.000Z",
  policiesAcceptedAt: "2026-11-30T10:01:00.000Z",
};

async function renderPage() {
  render(await HotelCheckoutPayPage({ params: Promise.resolve({ id: "r1" }) }));
}

beforeEach(() => {
  mockServerFetch.mockReset();
  expire = undefined;
});

describe("/checkout/hotel/[id]/pay (HTL-5)", () => {
  it("PAY-01: loads the reservation on the server and shows the total, the countdown and the Stripe card form", async () => {
    mockServerFetch.mockResolvedValue(HELD);
    await renderPage();
    expect(mockServerFetch).toHaveBeenCalledWith("/hotel-bookings/r1");
    expect(screen.getByRole("heading", { name: "Pay for your reservation" })).toBeInTheDocument();
    expect(screen.getByText("Nile View Hotel")).toBeInTheDocument();
    expect(screen.getByText(/Sun, 20 Dec 2026 to Wed, 23 Dec 2026 · 3 nights · 2 rooms/)).toBeInTheDocument();
    expect(screen.getByText("USD 660.00")).toBeInTheDocument();
    expect(screen.getByText("countdown hotel until 2026-11-30T10:10:00.000Z back to /hotels")).toBeInTheDocument();
    expect(screen.getByText("card form hotel r1")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Back to the summary" })).toHaveAttribute("href", "/checkout/hotel/r1/summary");
  });

  it("PAY-02: payment is blocked until the policies are accepted, with a way to accept them", async () => {
    mockServerFetch.mockResolvedValue({ ...HELD, policiesAcceptedAt: null });
    await renderPage();
    expect(screen.getByRole("heading", { name: "Accept the hotel's policies first" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Review and accept the policies" })).toHaveAttribute("href", "/checkout/hotel/r1/summary");
    expect(screen.queryByText(/card form/)).not.toBeInTheDocument();
  });

  it("HTL-18: a reservation that is not found (expired hold, not mine) explains it and links back to search", async () => {
    mockServerFetch.mockRejectedValue(new ApiError(404, "Reservation not found"));
    await renderPage();
    expect(screen.getByRole("heading", { name: "This reservation is not available" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Back to hotel search" })).toHaveAttribute("href", "/hotels");
    expect(screen.queryByText(/card form/)).not.toBeInTheDocument();
  });

  it("HTL-17: an already paid reservation is not paid again and links to its confirmation", async () => {
    mockServerFetch.mockResolvedValue({ ...HELD, status: "CONFIRMED", holdExpiresAt: null });
    await renderPage();
    expect(screen.getByRole("heading", { name: "This reservation is already paid" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "View the confirmation" })).toHaveAttribute("href", "/hotel-bookings/r1/confirmation");
    expect(screen.queryByText(/card form/)).not.toBeInTheDocument();
  });

  it("GEN-11: a cancelled reservation cannot be paid", async () => {
    mockServerFetch.mockResolvedValue({ ...HELD, status: "CANCELLED", holdExpiresAt: null });
    await renderPage();
    expect(screen.getByRole("heading", { name: "This reservation can no longer be paid" })).toBeInTheDocument();
    expect(screen.getByText("It was cancelled, so there is nothing to pay.")).toBeInTheDocument();
    expect(screen.queryByText(/card form/)).not.toBeInTheDocument();
  });

  it("GEN-11 / HTL-18: an expired reservation says the hold ended (not 'cancelled')", async () => {
    mockServerFetch.mockResolvedValue({ ...HELD, status: "EXPIRED", holdExpiresAt: null });
    await renderPage();
    expect(screen.getByRole("heading", { name: "This reservation can no longer be paid" })).toBeInTheDocument();
    expect(screen.getByText(/Its 10-minute hold ended/)).toBeInTheDocument();
    expect(screen.queryByText(/It was cancelled/)).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Back to hotel search" })).toHaveAttribute("href", "/hotels");
    expect(screen.queryByText(/card form/)).not.toBeInTheDocument();
  });

  it("ACC-04: an expired session (401) renders the session recovery instead of re-throwing", async () => {
    mockServerFetch.mockRejectedValue(new ApiError(401, "Please log in to continue."));
    await expect(renderPage()).resolves.toBeUndefined();
    expect(screen.getByText("session recovery")).toBeInTheDocument();
  });

  it("GEN-16: a server error shows the message and a way to try again", async () => {
    mockServerFetch.mockRejectedValue(new ApiError(500, "Something went wrong on our side. Please try again later."));
    await renderPage();
    expect(screen.getByRole("alert")).toHaveTextContent("Something went wrong on our side. Please try again later.");
    expect(screen.getByRole("link", { name: /Try again/ })).toHaveAttribute("href", "/checkout/hotel/r1/pay");
  });
});

describe("PayActions (PAY-01, HTL-18)", () => {
  it("HTL-18: when the hold runs out, the card form is hidden (no payment after the hold)", () => {
    render(<PayActions reservationId="r1" holdExpiresAt="2026-11-30T10:10:00.000Z" searchHref="/hotels" />);
    expect(screen.getByText("card form hotel r1")).toBeInTheDocument();
    act(() => expire?.());
    expect(screen.queryByText(/card form/)).not.toBeInTheDocument();
    expect(screen.getByText(/countdown hotel/)).toBeInTheDocument();
  });
});
