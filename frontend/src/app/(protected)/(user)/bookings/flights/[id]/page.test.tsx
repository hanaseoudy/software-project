import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";

import { ToastProvider } from "@/components/feedback";
import { ApiError, apiFetch } from "@/lib/api";
import { serverFetch } from "@/lib/api/server";

import { FlightBookingDetailsView } from "./booking-details";
import type { FlightBookingDetails } from "./booking-details-data";
import FlightBookingDetailsPage, { dynamic } from "./page";

jest.mock("@/lib/api/server", () => ({ serverFetch: jest.fn() }));
jest.mock("@/lib/api", () => {
  const actual = jest.requireActual("@/lib/api");
  return { ...actual, apiFetch: jest.fn() };
});
jest.mock("@/components/auth", () => ({ SessionRecovery: () => <p>session recovery</p> }));
const refresh = jest.fn();
jest.mock("next/navigation", () => ({ useRouter: () => ({ refresh, push: jest.fn(), replace: jest.fn() }) }));

const mockServerFetch = serverFetch as jest.MockedFunction<typeof serverFetch>;
const mockApiFetch = apiFetch as jest.MockedFunction<typeof apiFetch>;

const NOW = new Date("2026-12-01T10:00:00.000Z");

// GET /api/flight-bookings/:id (backend findMineById), fictional data.
const BOOKING: FlightBookingDetails = {
  bookingId: "b1",
  status: "CONFIRMED",
  tripType: "ONE_WAY",
  cabinClass: "ECONOMY",
  flights: [
    {
      segment: "OUTBOUND",
      flightNumber: "MS777",
      airlineName: "EgyptAir",
      departureAirport: { iataCode: "CAI", name: "Cairo International", city: "Cairo", timezone: "Africa/Cairo" },
      arrivalAirport: { iataCode: "DXB", name: "Dubai International", city: "Dubai", timezone: "Asia/Dubai" },
      departureTime: "2026-12-05T10:00:00.000Z",
      arrivalTime: "2026-12-05T13:00:00.000Z",
      durationMinutes: 180,
    },
  ],
  passengers: [
    {
      firstName: "Test",
      lastName: "Traveller",
      type: "ADULT",
      dateOfBirth: "1990-01-01",
      documentType: "PASSPORT",
      documentNumber: "TEST0001",
      baggage: [{ weightKg: 23, isExtra: false }],
      extraBags: 0,
    },
  ],
  pricing: { currency: "USD", fareTotal: 100, baggageFees: 20, total: 120 },
  bookingReference: "FLT-7K3M9QXA",
  refund: null,
};

const QUOTE = {
  bookingId: "b1",
  departureTime: "2026-12-05T10:00:00.000Z",
  paidAmount: 120,
  currency: "USD",
  refundAmount: 60,
  refundPercent: 50,
  appliedPolicy: { daysRemaining: 4, daysBeforeDeparture: 3, refundPercent: 50 },
};

function renderView(booking: FlightBookingDetails = BOOKING) {
  render(
    <ToastProvider>
      <FlightBookingDetailsView booking={booking} now={NOW} />
    </ToastProvider>,
  );
}

async function renderPage() {
  render(<ToastProvider>{await FlightBookingDetailsPage({ params: Promise.resolve({ id: "b1" }) })}</ToastProvider>);
}

beforeEach(() => {
  mockServerFetch.mockReset();
  mockApiFetch.mockReset();
  refresh.mockReset();
});

describe("/bookings/flights/[id] page (FLT-8)", () => {
  it("PDF §9: is Dynamic SSR and loads the booking with serverFetch (login cookie, no-store)", async () => {
    mockServerFetch.mockResolvedValue({ ...BOOKING });
    await renderPage();
    expect(dynamic).toBe("force-dynamic");
    expect(mockServerFetch).toHaveBeenCalledTimes(1);
    expect(mockServerFetch).toHaveBeenCalledWith("/flight-bookings/b1");
    expect(screen.getByRole("heading", { level: 1, name: "Flight booking details" })).toBeInTheDocument();
  });

  it("FLT-25: shows the reference, status, flights in airport time, passengers with documents and the total", () => {
    renderView();
    expect(screen.getByRole("heading", { name: /Booking reference/ })).toHaveTextContent("FLT-7K3M9QXA");
    expect(screen.getByText("Confirmed")).toBeInTheDocument();
    expect(screen.getByText(/One way · Economy · 1 passenger/)).toBeInTheDocument();

    const flights = screen.getByRole("region", { name: "Flights" });
    expect(within(flights).getByRole("heading", { name: "Outbound: EgyptAir MS777" })).toBeInTheDocument();
    expect(flights).toHaveTextContent("Cairo International (CAI), Cairo, Sat 5 Dec 2026, 12:00 GMT+2");
    expect(flights).toHaveTextContent("Dubai International (DXB), Dubai, Sat 5 Dec 2026, 17:00 GMT+4");

    const passengers = screen.getByRole("region", { name: "Passengers" });
    expect(passengers).toHaveTextContent("Test Traveller");
    expect(passengers).toHaveTextContent("Adult · 1 bag");
    expect(passengers).toHaveTextContent("Passport TEST0001");

    const payment = screen.getByRole("region", { name: "Payment" });
    expect(payment).toHaveTextContent("Seat faresUSD 100.00");
    expect(payment).toHaveTextContent("Baggage feesUSD 20.00");
    expect(payment).toHaveTextContent("TotalUSD 120.00");
    expect(screen.getByRole("link", { name: "My flight bookings" })).toHaveAttribute("href", "/bookings/flights");
  });

  it("FLT-23: a confirmed booking offers the e-ticket download", () => {
    renderView();
    expect(screen.getByRole("button", { name: "Download e-ticket (PDF)" })).toBeEnabled();
  });

  it("FLT-23: no e-ticket and no cancel for a booking that is not confirmed yet", () => {
    renderView({ ...BOOKING, status: "PENDING_PAYMENT", bookingReference: null });
    expect(screen.getByRole("heading", { name: /Booking reference/ })).toHaveTextContent("Not issued yet");
    expect(screen.queryByRole("button", { name: "Download e-ticket (PDF)" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Cancel booking" })).not.toBeInTheDocument();
  });

  it("FLT-26 / GEN-03: shows the refund from the airline's tiers, then cancels only after the dialog is confirmed", async () => {
    mockApiFetch.mockImplementation(async (path: string) => {
      if (path === "/flight-bookings/b1/cancellation-quote") return QUOTE;
      if (path === "/flight-bookings/b1/cancel")
        return {
          bookingId: "b1",
          status: "CANCELLED",
          refund: { id: "r1", amount: 60, currency: "USD", status: "pending" },
          refundAmount: 60,
        };
      throw new Error(`Unexpected request: ${path}`);
    });
    renderView();

    fireEvent.click(screen.getByRole("button", { name: "Cancel booking" }));
    expect(await screen.findByText("Refund if you cancel now")).toBeInTheDocument();
    expect(mockApiFetch).toHaveBeenCalledWith("/flight-bookings/b1/cancellation-quote");
    const panel = screen.getByRole("region", { name: "Cancel this booking" });
    expect(panel).toHaveTextContent("You get USD 60.00 back: 50% of the USD 120.00 you paid.");
    expect(panel).toHaveTextContent(
      "Your flight departs in 4 days; the airline refunds 50% when you cancel 3 days or more before departure.",
    );
    // Seeing the quote cancels nothing.
    expect(mockApiFetch).not.toHaveBeenCalledWith("/flight-bookings/b1/cancel", expect.anything());

    fireEvent.click(screen.getByRole("button", { name: "Cancel booking" }));
    const dialog = await screen.findByRole("alertdialog");
    expect(dialog).toHaveTextContent("You get USD 60.00 back");
    fireEvent.click(within(dialog).getByRole("button", { name: "Yes, cancel booking" }));

    await waitFor(() => expect(refresh).toHaveBeenCalledTimes(1));
    expect(mockApiFetch).toHaveBeenCalledWith("/flight-bookings/b1/cancel", { method: "POST", json: { confirm: true } });
    expect(await screen.findByText(/Your booking is cancelled. A refund of USD 60.00 has been requested./)).toBeInTheDocument();
  });

  it("GEN-03: 'Keep booking' in the dialog sends nothing", async () => {
    mockApiFetch.mockResolvedValue(QUOTE);
    renderView();
    fireEvent.click(screen.getByRole("button", { name: "Cancel booking" }));
    await screen.findByText("Refund if you cancel now");
    fireEvent.click(screen.getByRole("button", { name: "Cancel booking" }));
    const dialog = await screen.findByRole("alertdialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "Keep booking" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
    expect(mockApiFetch).toHaveBeenCalledTimes(1);
    expect(refresh).not.toHaveBeenCalled();
  });

  it("FLT-26: a 0% tier says there is no refund", async () => {
    mockApiFetch.mockResolvedValue({
      ...QUOTE,
      refundAmount: 0,
      refundPercent: 0,
      appliedPolicy: { daysRemaining: 0, refundPercent: 0 },
    });
    renderView();
    fireEvent.click(screen.getByRole("button", { name: "Cancel booking" }));
    const panel = await screen.findByText(/You get no refund/);
    expect(panel).toHaveTextContent("You get no refund: the airline refunds 0% this close to departure (you paid USD 120.00).");
    expect(screen.getByText("Your flight departs in 0 days, so no refund tier of the airline applies.")).toBeInTheDocument();
  });

  it("FLT-26: a failed cancel keeps the dialog open with the backend message and does not reload", async () => {
    mockApiFetch.mockImplementation(async (path: string) => {
      if (path.endsWith("/cancellation-quote")) return QUOTE;
      throw new ApiError(409, "Cancellation is not possible after departure");
    });
    renderView();
    fireEvent.click(screen.getByRole("button", { name: "Cancel booking" }));
    await screen.findByText("Refund if you cancel now");
    fireEvent.click(screen.getByRole("button", { name: "Cancel booking" }));
    const dialog = await screen.findByRole("alertdialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "Yes, cancel booking" }));
    expect(await within(dialog).findByRole("alert")).toHaveTextContent("Cancellation is not possible after departure");
    expect(refresh).not.toHaveBeenCalled();
  });

  it("FLT-26: if the quote can't be loaded, the backend message is shown", async () => {
    mockApiFetch.mockRejectedValue(new ApiError(409, "Only a confirmed booking can be cancelled"));
    renderView();
    fireEvent.click(screen.getByRole("button", { name: "Cancel booking" }));
    expect(await screen.findByText("We couldn't check your refund")).toBeInTheDocument();
    expect(screen.getByText("Only a confirmed booking can be cancelled")).toBeInTheDocument();
  });

  it("FLT-26: cancelling is blocked after departure", () => {
    renderView({
      ...BOOKING,
      flights: [{ ...BOOKING.flights[0], departureTime: "2026-11-30T10:00:00.000Z", arrivalTime: "2026-11-30T13:00:00.000Z" }],
    });
    expect(screen.queryByRole("button", { name: "Cancel booking" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Change flight" })).not.toBeInTheDocument();
    expect(screen.getByText("This flight has already departed, so the booking can no longer be cancelled.")).toBeInTheDocument();
  });

  it.each([
    ["pending", "Refund pending", "Your refund has been requested and is being processed."],
    ["refunded", "Refunded", "Your refund has been processed to the card you paid with."],
    ["failed", "Refund failed", "Your refund could not be processed. Please contact support."],
  ] as const)("PAY-03: a cancelled booking shows its refund status (%s)", (status, label, text) => {
    renderView({
      ...BOOKING,
      status: "CANCELLED",
      refund: { id: "r1", amount: 60, currency: "USD", status, reason: null, processedAt: null },
    });
    const refund = screen.getByRole("region", { name: "Refund" });
    expect(refund).toHaveTextContent(label);
    expect(refund).toHaveTextContent("USD 60.00");
    expect(refund).toHaveTextContent(text);
    expect(screen.queryByRole("button", { name: "Cancel booking" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Download e-ticket (PDF)" })).not.toBeInTheDocument();
  });

  it("ACC-11: another user's or an unknown booking (404) shows 'not found' and nothing about it", async () => {
    mockServerFetch.mockRejectedValue(new ApiError(404, "Booking not found"));
    await renderPage();
    expect(screen.getByText("We couldn't find this booking")).toBeInTheDocument();
  });

  it("ACC-04: an expired session (401) renders the session recovery instead of re-throwing", async () => {
    mockServerFetch.mockRejectedValue(new ApiError(401, "Unauthorized"));
    await renderPage();
    expect(screen.getByText("session recovery")).toBeInTheDocument();
  });

  it("GEN-16: any other error shows the message with a way to try again", async () => {
    mockServerFetch.mockRejectedValue(new ApiError(500, "Server error"));
    await renderPage();
    expect(screen.getByText("We couldn't load your booking")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Try again" })).toHaveAttribute("href", "/bookings/flights/b1");
  });
});
