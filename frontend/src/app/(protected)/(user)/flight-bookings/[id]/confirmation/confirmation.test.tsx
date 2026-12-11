import { act, fireEvent, render, screen, within } from "@testing-library/react";

import { ApiError, apiFetch } from "@/lib/api";
import { serverFetch } from "@/lib/api/server";

import { ConfirmationPoller } from "./confirmation-poller";
import FlightBookingConfirmationPage, { dynamic } from "./page";

jest.mock("@/lib/api/server", () => ({ serverFetch: jest.fn() }));
jest.mock("@/lib/api", () => {
  const actual = jest.requireActual("@/lib/api");
  return { ...actual, apiFetch: jest.fn() };
});
jest.mock("@/components/auth", () => ({ SessionRecovery: () => <p>session recovery</p> }));

const mockServerFetch = serverFetch as jest.MockedFunction<typeof serverFetch>;
const mockApiFetch = apiFetch as jest.MockedFunction<typeof apiFetch>;

const CONFIRMATION_PATH = "/flight-bookings/b1/confirmation";
const SUMMARY_PATH = "/flight-bookings/b1/summary";

// GET /api/flight-bookings/:id/summary (backend utils/booking-summary.ts), fictional data.
const SUMMARY = {
  bookingId: "b1",
  status: "CONFIRMED",
  tripType: "ONE_WAY",
  cabinClass: "PREMIUM_ECONOMY",
  holdExpiresAt: null,
  canPay: false,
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
      baggage: [
        { weightKg: 23, isExtra: false },
        { weightKg: 23, isExtra: true },
      ],
      extraBags: 1,
    },
  ],
  baggage: { extraBags: 1, fees: 50 },
  pricing: { currency: "USD", fareTotal: 100, baggageFees: 50, total: 150 },
};
// GET /api/flight-bookings/:id/confirmation: the summary plus the booking reference.
const CONFIRMED = { ...SUMMARY, bookingReference: "FLT-7K3M9QXA" };

const notConfirmed = () => {
  throw new ApiError(409, "Booking is not confirmed yet");
};
const withStatus = (status: string) => () => ({ ...SUMMARY, status });

/** Answers each backend path with its handler (a handler may throw an ApiError). */
function backend(mock: jest.Mock | jest.MockedFunction<typeof apiFetch>, routes: Record<string, () => unknown>) {
  (mock as jest.Mock).mockImplementation(async (path: string) => {
    const handler = routes[path];
    if (!handler) throw new Error(`Unexpected request: ${path}`);
    return handler();
  });
}

const callsTo = (mock: jest.Mock | jest.MockedFunction<typeof apiFetch>, path: string) =>
  (mock as jest.Mock).mock.calls.filter(([called]) => called === path).length;

async function renderPage() {
  render(await FlightBookingConfirmationPage({ params: Promise.resolve({ id: "b1" }) }));
}

beforeEach(() => {
  mockServerFetch.mockReset();
  mockApiFetch.mockReset();
});

describe("/flight-bookings/[id]/confirmation page (FLT-6, FLT-23)", () => {
  it("PDF §9: is Dynamic SSR and loads the booking through serverFetch (login cookie, no-store) with no caching option", async () => {
    backend(mockServerFetch, { [CONFIRMATION_PATH]: () => CONFIRMED });
    await renderPage();
    expect(dynamic).toBe("force-dynamic");
    // Exactly the path: serverFetch's own defaults apply (cookie forwarding and cache: "no-store",
    // proven in src/lib/api/server.test.ts).
    expect(mockServerFetch).toHaveBeenCalledTimes(1);
    expect(mockServerFetch).toHaveBeenCalledWith(CONFIRMATION_PATH);
  });

  it("FLT-23: a confirmed booking shows its reference, status, flight, passengers and total paid, with the e-ticket download", async () => {
    backend(mockServerFetch, { [CONFIRMATION_PATH]: () => CONFIRMED });
    await renderPage();

    expect(screen.getByRole("heading", { level: 1, name: "Your flight booking" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Booking confirmed" })).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Booking reference" })).toHaveTextContent("FLT-7K3M9QXA");
    expect(screen.getByText("Confirmed")).toBeInTheDocument();
    expect(screen.getByText(/One way · Premium economy · 1 passenger/)).toBeInTheDocument();

    const flights = screen.getByRole("region", { name: "Flights" });
    expect(within(flights).getByRole("heading", { name: "Outbound: EgyptAir MS777" })).toBeInTheDocument();
    // GEN-06: each time in its own airport's time zone (Cairo UTC+2, Dubai UTC+4).
    expect(flights).toHaveTextContent("Cairo International (CAI), Cairo, Sat 5 Dec 2026, 12:00 GMT+2");
    expect(flights).toHaveTextContent("Dubai International (DXB), Dubai, Sat 5 Dec 2026, 17:00 GMT+4");
    expect(flights).toHaveTextContent("3h 0m");

    const passengers = screen.getByRole("region", { name: "Passengers" });
    expect(passengers).toHaveTextContent("Test Traveller");
    expect(passengers).toHaveTextContent("Adult · 2 bags (1 extra)");

    // PAY-04: amounts in the booking currency, "USD 150.00".
    const payment = screen.getByRole("region", { name: "Payment" });
    expect(payment).toHaveTextContent("Seat faresUSD 100.00");
    expect(payment).toHaveTextContent("Baggage feesUSD 50.00");
    expect(payment).toHaveTextContent("Total paidUSD 150.00");

    expect(screen.getByRole("button", { name: "Download e-ticket (PDF)" })).toBeEnabled();
    expect(screen.getByRole("link", { name: "My flight bookings" })).toHaveAttribute("href", "/bookings/flights");
    expect(callsTo(mockServerFetch, SUMMARY_PATH)).toBe(0);
  });

  it("GEN-11: a completed booking is still shown with its e-ticket (the backend serves CONFIRMED and COMPLETED)", async () => {
    backend(mockServerFetch, { [CONFIRMATION_PATH]: () => ({ ...CONFIRMED, status: "COMPLETED" }) });
    await renderPage();
    expect(screen.getByText("Completed")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Download e-ticket (PDF)" })).toBeEnabled();
  });

  it.each([
    ["PENDING_PAYMENT", "payment webhook not processed yet"],
    ["CONFIRMED", "booking reference not generated yet"],
  ])("PAY-01: on a 409 with real status %s (%s) it shows the confirming state, never a confirmation", async (status) => {
    backend(mockServerFetch, { [CONFIRMATION_PATH]: notConfirmed, [SUMMARY_PATH]: withStatus(status) });
    await renderPage();

    expect(mockServerFetch).toHaveBeenCalledWith(SUMMARY_PATH);
    const region = screen.getByRole("status");
    expect(region).toHaveAttribute("aria-live", "polite");
    expect(region).toHaveTextContent("We're confirming your payment");
    expect(screen.queryByRole("heading", { name: "Booking confirmed" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Download e-ticket/ })).not.toBeInTheDocument();
  });

  it("GEN-11 / FLT-22: an expired booking says the hold ended, with no e-ticket and a way to search again", async () => {
    backend(mockServerFetch, { [CONFIRMATION_PATH]: notConfirmed, [SUMMARY_PATH]: withStatus("EXPIRED") });
    await renderPage();

    expect(screen.getByRole("heading", { name: "This booking has expired" })).toBeInTheDocument();
    expect(screen.getByText("Expired")).toBeInTheDocument();
    expect(screen.getByText(/10-minute hold ended/)).toBeInTheDocument();
    expect(screen.queryByText(/cancelled/)).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Search flights" })).toHaveAttribute("href", "/flights");
    expect(screen.queryByRole("button", { name: /Download e-ticket/ })).not.toBeInTheDocument();
    expect(screen.queryByText("FLT-7K3M9QXA")).not.toBeInTheDocument();
  });

  it("GEN-11: a cancelled booking says it was cancelled, with no e-ticket", async () => {
    backend(mockServerFetch, { [CONFIRMATION_PATH]: notConfirmed, [SUMMARY_PATH]: withStatus("CANCELLED") });
    await renderPage();

    expect(screen.getByRole("heading", { name: "This booking was cancelled" })).toBeInTheDocument();
    expect(screen.getByText("Cancelled")).toBeInTheDocument();
    expect(screen.queryByText(/hold ended/)).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "My flight bookings" })).toHaveAttribute("href", "/bookings/flights");
    expect(screen.queryByRole("button", { name: /Download e-ticket/ })).not.toBeInTheDocument();
  });

  it.each([404, 403, 400])(
    "ACC-11: %i (unknown id or another user's booking) shows 'not found' and nothing about a booking",
    async (status) => {
      backend(mockServerFetch, {
        [CONFIRMATION_PATH]: () => {
          throw new ApiError(status, "Booking not found");
        },
      });
      await renderPage();

      expect(screen.getByRole("heading", { name: "We couldn't find this booking" })).toBeInTheDocument();
      expect(screen.getByRole("link", { name: "My flight bookings" })).toHaveAttribute("href", "/bookings/flights");
      expect(screen.queryByRole("region", { name: "Flights" })).not.toBeInTheDocument();
      expect(screen.queryByRole("button", { name: /Download e-ticket/ })).not.toBeInTheDocument();
      expect(callsTo(mockServerFetch, SUMMARY_PATH)).toBe(0);
    },
  );

  it("ACC-04: an expired session (401) renders the session recovery instead of re-throwing", async () => {
    backend(mockServerFetch, {
      [CONFIRMATION_PATH]: () => {
        throw new ApiError(401, "Please log in to continue.");
      },
    });
    await expect(renderPage()).resolves.toBeUndefined();
    expect(screen.getByText("session recovery")).toBeInTheDocument();
  });

  it.each([
    [500, "Something went wrong on our side. Please try again later."],
    [0, "We couldn't reach the server. Check your connection and try again."],
  ])("GEN-16: a %i error shows the message and a way to try again", async (status, message) => {
    backend(mockServerFetch, {
      [CONFIRMATION_PATH]: () => {
        throw new ApiError(status, message);
      },
    });
    await renderPage();

    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent("We couldn't load your booking");
    expect(alert).toHaveTextContent(message);
    expect(screen.getByRole("link", { name: /Try again/ })).toHaveAttribute("href", "/flight-bookings/b1/confirmation");
  });

  it("GEN-16: if the status check after a 409 fails, it shows the error instead of guessing a state", async () => {
    backend(mockServerFetch, {
      [CONFIRMATION_PATH]: notConfirmed,
      [SUMMARY_PATH]: () => {
        throw new ApiError(500, "Something went wrong on our side. Please try again later.");
      },
    });
    await renderPage();

    expect(screen.getByRole("alert")).toHaveTextContent("Something went wrong on our side. Please try again later.");
    expect(screen.queryByText(/confirming your payment/)).not.toBeInTheDocument();
  });
});

describe("ConfirmationPoller (PAY-01 webhook wait: every 3 s, one request at a time, at most 60 s)", () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  const advance = (ms: number) =>
    act(async () => {
      await jest.advanceTimersByTimeAsync(ms);
    });

  it("checks every 3 seconds and switches to the confirmation when the backend confirms, then stops", async () => {
    let checks = 0;
    backend(mockApiFetch, {
      [CONFIRMATION_PATH]: () => (++checks < 3 ? notConfirmed() : CONFIRMED),
      [SUMMARY_PATH]: withStatus("PENDING_PAYMENT"),
    });
    render(<ConfirmationPoller bookingId="b1" />);

    expect(screen.getByRole("status")).toHaveTextContent("We're confirming your payment");
    expect(mockApiFetch).not.toHaveBeenCalled();

    await advance(2999);
    expect(checks).toBe(0);
    await advance(1);
    expect(checks).toBe(1);
    await advance(3000);
    expect(checks).toBe(2);
    expect(screen.getByRole("status")).toHaveTextContent("We're confirming your payment");

    await advance(3000);
    expect(checks).toBe(3);
    expect(screen.getByRole("region", { name: "Booking reference" })).toHaveTextContent("FLT-7K3M9QXA");
    expect(screen.getByRole("button", { name: "Download e-ticket (PDF)" })).toBeEnabled();

    await advance(30_000);
    expect(checks).toBe(3);
  });

  it.each([
    ["EXPIRED", "This booking has expired"],
    ["CANCELLED", "This booking was cancelled"],
  ])("stops polling when the real status becomes %s and shows that state", async (status, heading) => {
    let summaries = 0;
    backend(mockApiFetch, {
      [CONFIRMATION_PATH]: notConfirmed,
      [SUMMARY_PATH]: () => ({ ...SUMMARY, status: ++summaries < 2 ? "PENDING_PAYMENT" : status }),
    });
    render(<ConfirmationPoller bookingId="b1" />);

    await advance(6000);
    expect(screen.getByRole("heading", { name: heading })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Download e-ticket/ })).not.toBeInTheDocument();

    await advance(30_000);
    expect(callsTo(mockApiFetch, CONFIRMATION_PATH)).toBe(2);
  });

  it("stops polling when the page is left (no timers or requests after unmount)", async () => {
    backend(mockApiFetch, { [CONFIRMATION_PATH]: notConfirmed, [SUMMARY_PATH]: withStatus("PENDING_PAYMENT") });
    const { unmount } = render(<ConfirmationPoller bookingId="b1" />);

    await advance(3000);
    expect(callsTo(mockApiFetch, CONFIRMATION_PATH)).toBe(1);
    unmount();
    await advance(60_000);
    expect(callsTo(mockApiFetch, CONFIRMATION_PATH)).toBe(1);
  });

  it("never sends a new request while the previous one is still running", async () => {
    backend(mockApiFetch, { [CONFIRMATION_PATH]: () => new Promise(() => {}) });
    render(<ConfirmationPoller bookingId="b1" />);

    await advance(30_000);
    expect(mockApiFetch).toHaveBeenCalledTimes(1);
  });

  it("after 60 seconds says the payment is still being processed (no fake success) and 'Check again' checks at once", async () => {
    let confirmed = false;
    backend(mockApiFetch, {
      [CONFIRMATION_PATH]: () => (confirmed ? CONFIRMED : notConfirmed()),
      [SUMMARY_PATH]: withStatus("PENDING_PAYMENT"),
    });
    render(<ConfirmationPoller bookingId="b1" />);

    await advance(60_000);
    expect(callsTo(mockApiFetch, CONFIRMATION_PATH)).toBe(20);
    expect(screen.getByRole("status")).toHaveTextContent("Your payment is still being processed");
    expect(screen.queryByRole("heading", { name: "Booking confirmed" })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "My flight bookings" })).toHaveAttribute("href", "/bookings/flights");

    await advance(60_000);
    expect(callsTo(mockApiFetch, CONFIRMATION_PATH)).toBe(20);

    confirmed = true;
    fireEvent.click(screen.getByRole("button", { name: "Check again" }));
    expect(screen.getByRole("status")).toHaveTextContent("We're confirming your payment");
    await advance(0);
    expect(callsTo(mockApiFetch, CONFIRMATION_PATH)).toBe(21);
    expect(screen.getByRole("region", { name: "Booking reference" })).toHaveTextContent("FLT-7K3M9QXA");
  });

  it.each([
    [500, "Something went wrong on our side. Please try again later."],
    [0, "We couldn't reach the server. Check your connection and try again."],
  ])("stops on a %i error, shows it, and 'Try again' starts checking again", async (status, message) => {
    let fail = true;
    backend(mockApiFetch, {
      [CONFIRMATION_PATH]: () => {
        if (fail) throw new ApiError(status, message);
        return CONFIRMED;
      },
    });
    render(<ConfirmationPoller bookingId="b1" />);

    await advance(3000);
    expect(screen.getByRole("alert")).toHaveTextContent(message);
    await advance(30_000);
    expect(mockApiFetch).toHaveBeenCalledTimes(1);

    fail = false;
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /Try again/ }));
    });
    await advance(0);
    expect(mockApiFetch).toHaveBeenCalledTimes(2);
    expect(screen.getByRole("region", { name: "Booking reference" })).toHaveTextContent("FLT-7K3M9QXA");
  });

  it("shows 'not found' and stops when the booking is not (or no longer) the user's", async () => {
    backend(mockApiFetch, {
      [CONFIRMATION_PATH]: () => {
        throw new ApiError(404, "Booking not found");
      },
    });
    render(<ConfirmationPoller bookingId="b1" />);

    await advance(3000);
    expect(screen.getByRole("heading", { name: "We couldn't find this booking" })).toBeInTheDocument();
    await advance(30_000);
    expect(mockApiFetch).toHaveBeenCalledTimes(1);
  });
});
