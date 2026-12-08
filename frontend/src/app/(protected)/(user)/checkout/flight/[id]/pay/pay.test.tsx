import { act, render, screen } from "@testing-library/react";

import { ApiError } from "@/lib/api";
import { serverFetch } from "@/lib/api/server";

import type { FlightBookingSummary } from "../summary/flight-summary";
import FlightCheckoutPayPage from "./page";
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

const HELD: FlightBookingSummary = {
  bookingId: "b1",
  status: "PENDING_PAYMENT",
  tripType: "ONE_WAY",
  cabinClass: "BUSINESS",
  holdExpiresAt: "2026-12-05T10:10:00.000Z",
  canPay: true,
  flights: [
    {
      segment: "OUTBOUND",
      flightNumber: "MS901",
      departureAirport: { iataCode: "CAI", timezone: "Africa/Cairo" },
      arrivalAirport: { iataCode: "DXB", timezone: "Asia/Dubai" },
      departureTime: "2026-12-10T08:00:00.000Z",
      arrivalTime: "2026-12-10T11:00:00.000Z",
      durationMinutes: 180,
    },
  ],
  passengers: [],
  baggage: { extraBags: 0, fees: 0 },
  pricing: { currency: "USD", fareTotal: 900, baggageFees: 40, total: 940 },
};

const policies = (accepted: boolean) => ({
  bookingId: "b1",
  policies: { bookingType: "flight", flights: [] },
  accepted,
  acceptedAt: accepted ? "2026-12-05T10:02:00.000Z" : null,
});

function backend(summary: unknown, policy: unknown) {
  mockServerFetch.mockImplementation(async (path: string) => {
    const answer = path.endsWith("/summary") ? summary : policy;
    if (answer instanceof Error) throw answer;
    return answer as never;
  });
}

async function renderPage() {
  render(await FlightCheckoutPayPage({ params: Promise.resolve({ id: "b1" }) }));
}

beforeEach(() => {
  mockServerFetch.mockReset();
  expire = undefined;
});

describe("/checkout/flight/[id]/pay (PAY-01, FLT-22)", () => {
  it("PAY-01: shows the total, the countdown and the Stripe card form once the policies are accepted", async () => {
    backend(HELD, policies(true));
    await renderPage();
    expect(mockServerFetch).toHaveBeenCalledWith("/flight-bookings/b1/summary");
    expect(mockServerFetch).toHaveBeenCalledWith("/bookings/flight/b1/policies");
    expect(screen.getByText("MS901 · CAI to DXB")).toBeInTheDocument();
    expect(screen.getByText("One way · Business · 0 passengers")).toBeInTheDocument();
    expect(screen.getByText("USD 940.00")).toBeInTheDocument();
    expect(screen.getByText("countdown flight until 2026-12-05T10:10:00.000Z back to /flights")).toBeInTheDocument();
    expect(screen.getByText("card form flight b1")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Back to the summary" })).toHaveAttribute("href", "/checkout/flight/b1/summary");
  });

  it("PAY-02: blocks the payment until the airline's policies are accepted", async () => {
    backend(HELD, policies(false));
    await renderPage();
    expect(screen.getByRole("heading", { name: "Accept the airline's policies first" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Review and accept the policies" })).toHaveAttribute("href", "/checkout/flight/b1/summary");
    expect(screen.queryByText(/card form/)).not.toBeInTheDocument();
  });

  it("FLT-22: no card form after the hold ended; a way back to search", async () => {
    backend({ ...HELD, status: "EXPIRED", canPay: false }, policies(true));
    await renderPage();
    expect(screen.getByRole("heading", { name: "This booking can no longer be paid" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Back to flight search" })).toHaveAttribute("href", "/flights");
    expect(screen.queryByText(/card form/)).not.toBeInTheDocument();
  });

  it("sends a paid booking to its confirmation", async () => {
    backend({ ...HELD, status: "CONFIRMED", canPay: false }, policies(true));
    await renderPage();
    expect(screen.getByRole("link", { name: "View the confirmation" })).toHaveAttribute("href", "/flight-bookings/b1/confirmation");
    expect(screen.queryByText(/card form/)).not.toBeInTheDocument();
  });

  it("says the booking is not available when it is not the user's (404)", async () => {
    backend(new ApiError(404, "Booking not found"), policies(true));
    await renderPage();
    expect(screen.getByRole("heading", { name: "This booking is not available" })).toBeInTheDocument();
  });

  it("does not show the card form when the policies cannot be checked, and offers a retry", async () => {
    backend(HELD, new ApiError(503, "Service unavailable"));
    await renderPage();
    expect(screen.getByRole("heading", { name: "We couldn't check the airline's policies" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Try again" })).toHaveAttribute("href", "/checkout/flight/b1/pay");
    expect(screen.queryByText(/card form/)).not.toBeInTheDocument();
  });

  it("offers to log in again when the session ended", async () => {
    backend(new ApiError(401, "Unauthorized"), policies(true));
    await renderPage();
    expect(screen.getByText("session recovery")).toBeInTheDocument();
  });

  it("FLT-22: hides the card form when the countdown reaches zero", () => {
    render(<PayActions bookingId="b1" holdExpiresAt={HELD.holdExpiresAt!} searchHref="/flights" />);
    expect(screen.getByText("card form flight b1")).toBeInTheDocument();
    act(() => expire?.());
    expect(screen.queryByText("card form flight b1")).not.toBeInTheDocument();
  });
});
