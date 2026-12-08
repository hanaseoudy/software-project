import { act, render, screen } from "@testing-library/react";

import { ApiError } from "@/lib/api";
import { serverFetch } from "@/lib/api/server";

import type { FlightBookingSummary } from "./flight-summary";
import FlightCheckoutSummaryPage from "./page";
import { SummaryActions } from "./summary-actions";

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
jest.mock("@/components/payments/policy-acceptance", () => ({
  PolicyAcceptance: (props: { bookingType: string; bookingId: string }) => (
    <p>
      policies {props.bookingType} {props.bookingId}
    </p>
  ),
}));
const mockServerFetch = serverFetch as jest.MockedFunction<typeof serverFetch>;

const HELD: FlightBookingSummary = {
  bookingId: "b1",
  status: "PENDING_PAYMENT",
  tripType: "ROUND_TRIP",
  cabinClass: "ECONOMY",
  holdExpiresAt: "2026-12-05T10:10:00.000Z",
  canPay: true,
  flights: [
    {
      segment: "OUTBOUND",
      flightNumber: "MS901",
      airlineName: "EgyptAir",
      departureAirport: { iataCode: "CAI", timezone: "Africa/Cairo" },
      arrivalAirport: { iataCode: "DXB", timezone: "Asia/Dubai" },
      departureTime: "2026-12-10T08:00:00.000Z",
      arrivalTime: "2026-12-10T11:00:00.000Z",
      durationMinutes: 180,
    },
    {
      segment: "RETURN",
      flightNumber: "MS902",
      airlineName: "EgyptAir",
      departureAirport: { iataCode: "DXB", timezone: "Asia/Dubai" },
      arrivalAirport: { iataCode: "CAI", timezone: "Africa/Cairo" },
      departureTime: "2026-12-15T08:00:00.000Z",
      arrivalTime: "2026-12-15T11:30:00.000Z",
      durationMinutes: 210,
    },
  ],
  passengers: [
    {
      firstName: "Mariam",
      lastName: "Mashoud",
      type: "ADULT",
      dateOfBirth: "1990-05-20",
      documentType: "PASSPORT",
      documentNumber: "A1234567",
      baggage: [
        { weightKg: 20, isExtra: true },
        { weightKg: 12.5, isExtra: true },
      ],
      extraBags: 2,
    },
    {
      firstName: "Omar",
      lastName: "Mashoud",
      type: "INFANT",
      dateOfBirth: "2026-01-01",
      documentType: "NATIONAL_ID",
      documentNumber: "N7654321",
      baggage: [],
      extraBags: 0,
    },
  ],
  baggage: { extraBags: 2, fees: 160 },
  pricing: { currency: "USD", fareTotal: 440, baggageFees: 160, total: 600 },
};

async function renderPage() {
  render(await FlightCheckoutSummaryPage({ params: Promise.resolve({ id: "b1" }) }));
}

beforeEach(() => {
  mockServerFetch.mockReset();
  expire = undefined;
});

describe("/checkout/flight/[id]/summary (FLT-21, FLT-22, PAY-02)", () => {
  it("FLT-21: shows the flights, passengers, baggage and total, then the countdown and the policies", async () => {
    mockServerFetch.mockResolvedValue(HELD);
    await renderPage();

    expect(mockServerFetch).toHaveBeenCalledWith("/flight-bookings/b1/summary");
    expect(screen.getByText("Round trip · Economy")).toBeInTheDocument();
    expect(screen.getByText("Outbound: EgyptAir MS901 · CAI to DXB")).toBeInTheDocument();
    expect(screen.getByText("Return: EgyptAir MS902 · DXB to CAI")).toBeInTheDocument();
    // GEN-06: each airport's local time.
    expect(screen.getByText(/Departs Thu 10 Dec 2026, 10:00 \(\s*CAI time\)/)).toBeInTheDocument();
    expect(screen.getByText(/Arrives Tue 15 Dec 2026, 13:30 \(\s*CAI time\) · 3 h 30 min/)).toBeInTheDocument();

    expect(screen.getByText("Mariam Mashoud · Adult")).toBeInTheDocument();
    expect(screen.getByText("Born 20 May 1990 · Passport A1234567")).toBeInTheDocument();
    expect(screen.getByText("2 extra bags: 20 kg, 12.5 kg")).toBeInTheDocument();
    expect(screen.getByText("Omar Mashoud · Infant")).toBeInTheDocument();
    expect(screen.getByText("No extra bags")).toBeInTheDocument();

    expect(screen.getByText("USD 440.00")).toBeInTheDocument();
    expect(screen.getByText("Extra baggage (2 bags)")).toBeInTheDocument();
    expect(screen.getByText("USD 160.00")).toBeInTheDocument();
    expect(screen.getByText("USD 600.00")).toBeInTheDocument();

    expect(screen.getByText("countdown flight until 2026-12-05T10:10:00.000Z back to /flights")).toBeInTheDocument();
    expect(screen.getByText("policies flight b1")).toBeInTheDocument();
  });

  it("FLT-22: says the hold ended and offers flight search when the booking can no longer be paid", async () => {
    mockServerFetch.mockResolvedValue({ ...HELD, status: "EXPIRED", canPay: false });
    await renderPage();
    expect(screen.getByRole("heading", { name: "This booking can no longer be paid" })).toBeInTheDocument();
    expect(screen.getByText(/10-minute hold ended/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Back to flight search" })).toHaveAttribute("href", "/flights");
    expect(screen.queryByText(/policies flight/)).not.toBeInTheDocument();
  });

  it("says a cancelled booking has nothing to pay", async () => {
    mockServerFetch.mockResolvedValue({ ...HELD, status: "CANCELLED", canPay: false, holdExpiresAt: null });
    await renderPage();
    expect(screen.getByText("It was cancelled, so there is nothing to pay.")).toBeInTheDocument();
  });

  it("sends a paid booking to its confirmation", async () => {
    mockServerFetch.mockResolvedValue({ ...HELD, status: "CONFIRMED", canPay: false });
    await renderPage();
    expect(screen.getByRole("link", { name: "View the confirmation" })).toHaveAttribute("href", "/flight-bookings/b1/confirmation");
  });

  it("says the booking is not available when it is not the user's (404)", async () => {
    mockServerFetch.mockRejectedValue(new ApiError(404, "Booking not found"));
    await renderPage();
    expect(screen.getByRole("heading", { name: "This booking is not available" })).toBeInTheDocument();
  });

  it("offers to log in again when the session ended", async () => {
    mockServerFetch.mockRejectedValue(new ApiError(401, "Unauthorized"));
    await renderPage();
    expect(screen.getByText("session recovery")).toBeInTheDocument();
  });

  it("offers a retry when the booking cannot be loaded", async () => {
    mockServerFetch.mockRejectedValue(new ApiError(503, "Service unavailable"));
    await renderPage();
    expect(screen.getByRole("heading", { name: "We couldn't load your booking" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Try again" })).toHaveAttribute("href", "/checkout/flight/b1/summary");
  });

  it("FLT-22: hides the policies when the countdown reaches zero", () => {
    render(<SummaryActions bookingId="b1" holdExpiresAt={HELD.holdExpiresAt!} searchHref="/flights" />);
    expect(screen.getByText("policies flight b1")).toBeInTheDocument();
    act(() => expire?.());
    expect(screen.queryByText("policies flight b1")).not.toBeInTheDocument();
    expect(screen.getByText(/countdown flight/)).toBeInTheDocument();
  });
});
