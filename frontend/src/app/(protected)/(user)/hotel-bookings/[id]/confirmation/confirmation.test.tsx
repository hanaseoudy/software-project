import { act, fireEvent, render, screen, within } from "@testing-library/react";

import { ApiError, apiFetch } from "@/lib/api";
import { serverFetch } from "@/lib/api/server";

import { ConfirmationPoller } from "./confirmation-poller";
import HotelReservationConfirmationPage, { dynamic } from "./page";

jest.mock("@/lib/api/server", () => ({ serverFetch: jest.fn() }));
jest.mock("@/lib/api", () => {
  const actual = jest.requireActual("@/lib/api");
  return { ...actual, apiFetch: jest.fn() };
});
jest.mock("@/components/auth", () => ({ SessionRecovery: () => <p>session recovery</p> }));

const mockServerFetch = serverFetch as jest.MockedFunction<typeof serverFetch>;
const mockApiFetch = apiFetch as jest.MockedFunction<typeof apiFetch>;

const PATH = "/hotel-bookings/r1";

// GET /api/hotel-bookings/:id (backend ReservationDetailsDto), fictional data. HTL-16: the total
// is the sum over rooms of nights x price per night = 3 x 100 + 3 x 120 = 660.
const CONFIRMED = {
  id: "r1",
  bookingReference: "HTL-7K3M9Q",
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
  holdExpiresAt: null,
  createdAt: "2026-12-01T09:30:00.000Z",
  policiesAcceptedAt: "2026-12-01T09:31:00.000Z",
  refund: null,
};
const PENDING = { ...CONFIRMED, status: "PENDING_PAYMENT", bookingReference: null, holdExpiresAt: "2026-12-01T09:40:00.000Z" };

/** Each call takes the next answer; the last one repeats. An ApiError is thrown. */
function answers(mock: jest.Mock | jest.MockedFunction<typeof apiFetch>, ...values: unknown[]) {
  let call = 0;
  (mock as jest.Mock).mockImplementation(async (path: string) => {
    if (path !== PATH) throw new Error(`Unexpected request: ${path}`);
    const value = values[Math.min(call++, values.length - 1)];
    if (value instanceof Error) throw value;
    return value;
  });
}

async function renderPage() {
  render(await HotelReservationConfirmationPage({ params: Promise.resolve({ id: "r1" }) }));
}

const noConfirmation = () => {
  expect(screen.queryByRole("heading", { name: "Reservation confirmed" })).not.toBeInTheDocument();
  expect(screen.queryByText("HTL-7K3M9Q")).not.toBeInTheDocument();
};

beforeEach(() => {
  mockServerFetch.mockReset();
  mockApiFetch.mockReset();
});

describe("/hotel-bookings/[id]/confirmation page (HTL-6, HTL-17)", () => {
  it("PDF §9: is Dynamic SSR and loads the reservation through serverFetch (login cookie, no-store) with no caching option", async () => {
    answers(mockServerFetch, CONFIRMED);
    await renderPage();
    expect(dynamic).toBe("force-dynamic");
    // Exactly the path: serverFetch's own defaults apply (cookie forwarding and cache: "no-store",
    // proven in src/lib/api/server.test.ts).
    expect(mockServerFetch).toHaveBeenCalledTimes(1);
    expect(mockServerFetch).toHaveBeenCalledWith(PATH);
  });

  it("HTL-17: a confirmed reservation shows its reference, status, hotel, dates, nights, guests, rooms and total, and no e-ticket", async () => {
    answers(mockServerFetch, CONFIRMED);
    await renderPage();

    expect(screen.getByRole("heading", { level: 1, name: "Your hotel reservation" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Reservation confirmed" })).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Booking reference" })).toHaveTextContent("HTL-7K3M9Q");
    expect(screen.getByText("Confirmed")).toBeInTheDocument();

    const stay = screen.getByRole("region", { name: "Your stay" });
    expect(stay).toHaveTextContent("Nile View Hotel");
    expect(stay).toHaveTextContent("1 Example Street");
    expect(stay).toHaveTextContent("Check-inSun 20 Dec 2026");
    expect(stay).toHaveTextContent("Check-outWed 23 Dec 2026");
    expect(stay).toHaveTextContent("Length3 nights");
    expect(stay).toHaveTextContent("Guests3 adults, 1 child");

    const rooms = screen.getByRole("region", { name: "2 Rooms" });
    const [first, second] = within(rooms).getAllByRole("listitem");
    expect(first).toHaveTextContent("Room 101 · Deluxe");
    expect(first).toHaveTextContent("2 adults, 1 child");
    expect(first).toHaveTextContent("USD 100.00 per night");
    expect(second).toHaveTextContent("Room 102 · Standard");
    expect(second).toHaveTextContent("1 adult");
    expect(second).toHaveTextContent("USD 120.00 per night");

    // PAY-04: the amount in the booking currency, "USD 660.00".
    expect(screen.getByRole("region", { name: "Payment" })).toHaveTextContent("Total paidUSD 660.00");

    // Hotels have no e-ticket (FLT-23 is flights only): no download, no button at all.
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
    expect(screen.queryByText(/e-ticket|download/i)).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Search hotels" })).toHaveAttribute("href", "/hotels");
  });

  it("missing hotel or room details (deleted since) do not break the page", async () => {
    answers(mockServerFetch, {
      ...CONFIRMED,
      hotel: { id: "h1", name: null, address: null },
      rooms: [{ roomId: "a", roomNumber: null, type: null, pricePerNight: 100, adults: 1, children: 0 }],
    });
    await renderPage();

    expect(screen.getByRole("region", { name: "Your stay" })).toHaveTextContent("Your hotel");
    expect(within(screen.getByRole("region", { name: "1 Room" })).getByRole("listitem")).toHaveTextContent("Room");
  });

  it("HTL-23 / GEN-11: a completed stay is shown with the Completed badge and is not polled", async () => {
    jest.useFakeTimers();
    try {
      answers(mockServerFetch, { ...CONFIRMED, status: "COMPLETED" });
      await renderPage();

      expect(screen.getByText("Completed")).toBeInTheDocument();
      expect(screen.getByRole("region", { name: "Booking reference" })).toHaveTextContent("HTL-7K3M9Q");
      await act(async () => {
        await jest.advanceTimersByTimeAsync(30_000);
      });
      expect(mockApiFetch).not.toHaveBeenCalled();
    } finally {
      jest.useRealTimers();
    }
  });

  it.each([
    ["PENDING_PAYMENT", PENDING],
    ["CONFIRMED without its reference yet", { ...CONFIRMED, bookingReference: null }],
  ])("PAY-01: %s shows the confirming state, never a confirmation", async (_name, reservation) => {
    answers(mockServerFetch, reservation);
    await renderPage();

    const region = screen.getByRole("status");
    expect(region).toHaveAttribute("aria-live", "polite");
    expect(region).toHaveTextContent("We're confirming your payment");
    noConfirmation();
  });

  it("GEN-11: a cancelled reservation says so, with no confirmation wording and a way forward", async () => {
    answers(mockServerFetch, { ...CONFIRMED, status: "CANCELLED" });
    await renderPage();

    expect(screen.getByRole("heading", { name: "This reservation was cancelled" })).toBeInTheDocument();
    expect(screen.getByText("Cancelled")).toBeInTheDocument();
    expect(screen.getByText(/HTL-7K3M9Q was cancelled, so it is no longer valid/)).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Reservation confirmed" })).not.toBeInTheDocument();
    expect(screen.queryByText("Total paid")).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Search hotels" })).toHaveAttribute("href", "/hotels");
  });

  it.each([404, 403, 400])(
    "ACC-11 / HTL-18: %i (unknown, another guest's, or an expired hold) shows 'not available' and nothing about a reservation",
    async (status) => {
      answers(mockServerFetch, new ApiError(status, "Reservation not found"));
      await renderPage();

      expect(screen.getByRole("heading", { name: "This reservation is not available" })).toBeInTheDocument();
      expect(screen.getByText(/10-minute hold ended/)).toBeInTheDocument();
      expect(screen.getByRole("link", { name: "Search hotels" })).toHaveAttribute("href", "/hotels");
      expect(screen.queryByText("Nile View Hotel")).not.toBeInTheDocument();
      noConfirmation();
    },
  );

  it("ACC-04: an expired session (401) renders the session recovery instead of re-throwing", async () => {
    answers(mockServerFetch, new ApiError(401, "Please log in to continue."));
    await expect(renderPage()).resolves.toBeUndefined();
    expect(screen.getByText("session recovery")).toBeInTheDocument();
  });

  it.each([
    [500, "Something went wrong on our side. Please try again later."],
    [0, "We couldn't reach the server. Check your connection and try again."],
  ])("GEN-16: a %i error shows the message and a way to try again", async (status, message) => {
    answers(mockServerFetch, new ApiError(status, message));
    await renderPage();

    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent("We couldn't load your reservation");
    expect(alert).toHaveTextContent(message);
    expect(screen.getByRole("link", { name: /Try again/ })).toHaveAttribute("href", "/hotel-bookings/r1/confirmation");
    noConfirmation();
  });

  it("an unknown status is treated as an error, not guessed", async () => {
    answers(mockServerFetch, { ...CONFIRMED, status: "SOMETHING_NEW" });
    await renderPage();

    expect(screen.getByRole("alert")).toHaveTextContent("We couldn't load your reservation");
    noConfirmation();
  });
});

describe("ConfirmationPoller (PAY-01 webhook wait: every 3 s, one request at a time, at most 60 s)", () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  const advance = (ms: number) =>
    act(async () => {
      await jest.advanceTimersByTimeAsync(ms);
    });

  it("checks every 3 seconds and switches to the confirmation once it is Confirmed with its reference, then stops", async () => {
    answers(mockApiFetch, PENDING, { ...CONFIRMED, bookingReference: null }, CONFIRMED);
    render(<ConfirmationPoller reservationId="r1" />);

    expect(screen.getByRole("status")).toHaveTextContent("We're confirming your payment");
    expect(mockApiFetch).not.toHaveBeenCalled();

    await advance(2999);
    expect(mockApiFetch).not.toHaveBeenCalled();
    await advance(1);
    expect(mockApiFetch).toHaveBeenCalledTimes(1);
    await advance(3000);
    expect(mockApiFetch).toHaveBeenCalledTimes(2);
    expect(screen.getByRole("status")).toHaveTextContent("We're confirming your payment");
    noConfirmation();

    await advance(3000);
    expect(mockApiFetch).toHaveBeenCalledTimes(3);
    expect(mockApiFetch).toHaveBeenLastCalledWith(PATH);
    expect(screen.getByRole("region", { name: "Booking reference" })).toHaveTextContent("HTL-7K3M9Q");

    await advance(30_000);
    expect(mockApiFetch).toHaveBeenCalledTimes(3);
  });

  it("stops when the reservation is cancelled and shows that state", async () => {
    answers(mockApiFetch, PENDING, { ...CONFIRMED, status: "CANCELLED" });
    render(<ConfirmationPoller reservationId="r1" />);

    await advance(6000);
    expect(screen.getByRole("heading", { name: "This reservation was cancelled" })).toBeInTheDocument();
    await advance(30_000);
    expect(mockApiFetch).toHaveBeenCalledTimes(2);
  });

  it("HTL-18: stops when the hold expired (the backend then answers 404) and says the reservation is not available", async () => {
    answers(mockApiFetch, PENDING, new ApiError(404, "Reservation not found"));
    render(<ConfirmationPoller reservationId="r1" />);

    await advance(6000);
    expect(screen.getByRole("heading", { name: "This reservation is not available" })).toBeInTheDocument();
    noConfirmation();
    await advance(30_000);
    expect(mockApiFetch).toHaveBeenCalledTimes(2);
  });

  it("stops polling when the page is left (no requests after unmount)", async () => {
    answers(mockApiFetch, PENDING);
    const { unmount } = render(<ConfirmationPoller reservationId="r1" />);

    await advance(3000);
    expect(mockApiFetch).toHaveBeenCalledTimes(1);
    unmount();
    await advance(60_000);
    expect(mockApiFetch).toHaveBeenCalledTimes(1);
  });

  it("never sends a new request while the previous one is still running", async () => {
    (mockApiFetch as jest.Mock).mockImplementation(() => new Promise(() => {}));
    render(<ConfirmationPoller reservationId="r1" />);

    await advance(30_000);
    expect(mockApiFetch).toHaveBeenCalledTimes(1);
  });

  it("after 60 seconds says the payment is still being processed (no fake success) and 'Check again' checks at once", async () => {
    answers(mockApiFetch, PENDING);
    render(<ConfirmationPoller reservationId="r1" />);

    await advance(60_000);
    expect(mockApiFetch).toHaveBeenCalledTimes(20);
    expect(screen.getByRole("status")).toHaveTextContent("Your payment is still being processed");
    noConfirmation();
    await advance(60_000);
    expect(mockApiFetch).toHaveBeenCalledTimes(20);

    answers(mockApiFetch, CONFIRMED);
    fireEvent.click(screen.getByRole("button", { name: "Check again" }));
    expect(screen.getByRole("status")).toHaveTextContent("We're confirming your payment");
    await advance(0);
    expect(mockApiFetch).toHaveBeenCalledTimes(21);
    expect(screen.getByRole("region", { name: "Booking reference" })).toHaveTextContent("HTL-7K3M9Q");
  });

  it.each([
    [500, "Something went wrong on our side. Please try again later."],
    [0, "We couldn't reach the server. Check your connection and try again."],
  ])("stops on a %i error, shows it, and 'Try again' starts checking again", async (status, message) => {
    answers(mockApiFetch, new ApiError(status, message), CONFIRMED);
    render(<ConfirmationPoller reservationId="r1" />);

    await advance(3000);
    expect(screen.getByRole("alert")).toHaveTextContent(message);
    await advance(30_000);
    expect(mockApiFetch).toHaveBeenCalledTimes(1);

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /Try again/ }));
    });
    await advance(0);
    expect(mockApiFetch).toHaveBeenCalledTimes(2);
    expect(screen.getByRole("region", { name: "Booking reference" })).toHaveTextContent("HTL-7K3M9Q");
  });
});
