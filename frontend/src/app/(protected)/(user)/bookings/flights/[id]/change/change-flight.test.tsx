import { fireEvent, render, screen, waitFor } from "@testing-library/react";

import { ToastProvider } from "@/components/feedback";
import { ApiError, apiFetch } from "@/lib/api";

import { CHANGE_POLLING, changeInput, ChangeFlight, searchQuery, type BookingData, type SearchFlight } from "./change-flight";

// The shared payment pieces have their own tests; here they only report what they were given.
jest.mock("@/components/payments/stripe-card-form", () => ({
  StripePresetPaymentForm: (props: { clientSecret: string; amount: number; currency: string; onPaid: () => void }) => (
    <div data-testid="card-form" data-secret={props.clientSecret} data-amount={`${props.currency} ${props.amount}`}>
      <button type="button" onClick={props.onPaid}>
        Stripe accepts the card
      </button>
    </div>
  ),
}));
jest.mock("@/components/payments/hold-countdown", () => ({
  HoldCountdown: (props: { holdExpiresAt: string; onExpire?: () => void }) => (
    <div data-testid="countdown" data-expires={props.holdExpiresAt}>
      <button type="button" onClick={props.onExpire}>
        Hold runs out
      </button>
    </div>
  ),
}));

beforeAll(() => {
  CHANGE_POLLING.intervalMs = 1;
  CHANGE_POLLING.timeoutMs = 200;
});

jest.mock("@/lib/api", () => {
  const actual = jest.requireActual("@/lib/api");
  return { ...actual, apiFetch: jest.fn() };
});

const mockFetch = apiFetch as jest.MockedFunction<typeof apiFetch>;

const CAI = { iataCode: "CAI", timezone: "Africa/Cairo" };
const JFK = { iataCode: "JFK", timezone: "America/New_York" };

const BOOKING: BookingData = {
  bookingId: "booking-1",
  status: "CONFIRMED",
  cabinClass: "ECONOMY",
  bookingReference: "BK-AAA111",
  flights: [
    {
      segment: "OUTBOUND",
      flightNumber: "MS777",
      departureAirport: CAI,
      arrivalAirport: JFK,
      departureTime: "2030-12-05T08:00:00.000Z",
      arrivalTime: "2030-12-05T21:00:00.000Z",
    },
  ],
  passengers: [{ type: "ADULT" }, { type: "ADULT" }, { type: "CHILD" }, { type: "INFANT" }],
  pricing: { currency: "USD", total: 1000 },
};

const OTHER: SearchFlight = {
  _id: "flight-2",
  flightNumber: "MS888",
  departureTime: "2030-12-06T08:00:00.000Z",
  arrivalTime: "2030-12-06T21:00:00.000Z",
  departureAirport: CAI,
  arrivalAirport: JFK,
  cabins: [
    { cabinId: "c1", cabinClass: "ECONOMY", seatsRemaining: 9, totalPrice: 900 },
    { cabinId: "c2", cabinClass: "BUSINESS", seatsRemaining: 2, totalPrice: 3000 },
  ],
};

let queue: unknown[] = [];

beforeEach(() => {
  mockFetch.mockReset();
  queue = [];
  mockFetch.mockImplementation((async () => {
    const next = queue.shift();
    if (next instanceof Error) throw next;
    return next;
  }) as never);
});

async function renderPage(booking: BookingData = BOOKING) {
  queue.push(booking);
  render(
    <ToastProvider>
      <ChangeFlight bookingId="booking-1" />
    </ToastProvider>,
  );
  await screen.findByRole("heading", { name: "Change your flight" });
}

const HIGHER_QUOTE = { currency: "USD", current: { amount: 1000 }, proposed: { amount: 1130 }, difference: 130, outcome: "PAY_DIFFERENCE" };
const PENDING = {
  changeId: "change-1",
  bookingId: "booking-1",
  status: "PENDING_PAYMENT",
  difference: 130,
  currency: "USD",
  amountDue: 130,
  clientSecret: "pi_change_secret",
  expiresAt: "2030-12-01T10:10:00.000Z",
};

/** Chooses a dearer flight, checks the price and continues to the payment step. */
async function higherFareToPayment() {
  await renderPage();
  await findAndChoose();
  queue.push(HIGHER_QUOTE);
  fireEvent.click(screen.getByRole("button", { name: "Check the new price" }));
  expect(await screen.findByText("You would pay USD 130.00 more.")).toBeInTheDocument();
  expect(screen.getByText(/the new seats are held for 10 minutes/)).toBeInTheDocument();
  queue.push(PENDING);
  fireEvent.click(screen.getByRole("button", { name: "Continue to payment" }));
  await screen.findByTestId("card-form");
}

async function findAndChoose() {
  queue.push({ outbound: [OTHER] });
  fireEvent.change(screen.getByLabelText(/^Outbound flight: date of the new flight/), { target: { value: "2030-12-06" } });
  fireEvent.click(screen.getByRole("button", { name: "Find outbound flights" }));
  fireEvent.click(await screen.findByRole("button", { name: "Choose MS888" }));
}

describe("helpers", () => {
  it("searchQuery uses the leg's route, the booked party and cabin", () => {
    const params = new URLSearchParams(searchQuery(BOOKING, BOOKING.flights[0], "2030-12-06"));
    expect(Object.fromEntries(params)).toEqual({
      departureAirport: "CAI",
      arrivalAirport: "JFK",
      departureDate: "2030-12-06",
      adults: "2",
      children: "1",
      infants: "1",
      cabinClass: "ECONOMY",
    });
  });

  it("changeInput sends only the legs that were replaced", () => {
    expect(changeInput({ OUTBOUND: "f1" })).toEqual({ outboundFlightId: "f1" });
    expect(changeInput({ RETURN: "f2" })).toEqual({ returnFlightId: "f2" });
    expect(changeInput({})).toEqual({});
  });
});

describe("FLT-16: change flight page (FLT-27)", () => {
  it("loads the booking and shows the current flight", async () => {
    await renderPage();

    expect(mockFetch).toHaveBeenCalledWith("/flight-bookings/booking-1");
    expect(screen.getByText("Booking BK-AAA111")).toBeInTheDocument();
    expect(screen.getByText(/Now: MS777, CAI to JFK/)).toBeInTheDocument();
  });

  it("only a confirmed booking can be changed", async () => {
    await renderPage({ ...BOOKING, status: "CANCELLED" });

    expect(screen.getByText("This booking cannot be changed")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Find outbound flights" })).not.toBeInTheDocument();
  });

  it("shows the backend's 404 for a booking that is not yours, with a way back", async () => {
    queue.push(new ApiError(404, "Booking not found"));
    render(
      <ToastProvider>
        <ChangeFlight bookingId="booking-1" />
      </ToastProvider>,
    );

    expect(await screen.findByText(/Booking not found/)).toBeInTheDocument();
  });

  it("asks for a date before searching", async () => {
    await renderPage();

    fireEvent.click(screen.getByRole("button", { name: "Find outbound flights" }));

    expect(screen.getByText("Choose the date of the new flight.")).toBeInTheDocument();
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  it("searches the same route and cabin and lists only flights that have that cabin", async () => {
    await renderPage();
    queue.push({
      outbound: [OTHER, { ...OTHER, _id: "flight-3", flightNumber: "MS999", cabins: [OTHER.cabins[1]] }],
    });
    fireEvent.change(screen.getByLabelText(/^Outbound flight: date of the new flight/), { target: { value: "2030-12-06" } });

    fireEvent.click(screen.getByRole("button", { name: "Find outbound flights" }));

    expect(await screen.findByRole("button", { name: "Choose MS888" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Choose MS999" })).not.toBeInTheDocument();
    expect(screen.getByText(/USD 900.00 for your passengers, 9 seats left/)).toBeInTheDocument();
    const url = String(mockFetch.mock.calls[1][0]);
    expect(url).toContain("/flights/search?");
    expect(url).toContain("cabinClass=ECONOMY");
    expect(url).toContain("adults=2");
  });

  it("says when no flight is found", async () => {
    await renderPage();
    queue.push({ outbound: [] });
    fireEvent.change(screen.getByLabelText(/^Outbound flight: date of the new flight/), { target: { value: "2030-12-06" } });

    fireEvent.click(screen.getByRole("button", { name: "Find outbound flights" }));

    expect(await screen.findByText("No flights found on this date in your cabin.")).toBeInTheDocument();
  });

  it("a lower fare: shows the refund, then changes the flight with confirm true", async () => {
    await renderPage();
    await findAndChoose();
    queue.push({
      currency: "USD",
      current: { amount: 1000 },
      proposed: { amount: 900 },
      difference: -100,
      outcome: "REFUND_DIFFERENCE",
    });
    fireEvent.click(screen.getByRole("button", { name: "Check the new price" }));
    expect(await screen.findByText("You get USD 100.00 back.")).toBeInTheDocument();
    expect(mockFetch).toHaveBeenLastCalledWith("/flight-bookings/booking-1/change-quote?outboundFlightId=flight-2");
    queue.push({ status: "COMPLETED", difference: -100, refund: { amount: 100, currency: "USD", status: "PENDING" } });

    fireEvent.click(screen.getByRole("button", { name: "Confirm the change" }));

    expect(await screen.findByText("Your flight was changed")).toBeInTheDocument();
    expect(mockFetch).toHaveBeenLastCalledWith("/flight-bookings/booking-1/change-flight", {
      method: "PATCH",
      json: { confirm: true, outboundFlightId: "flight-2" },
    });
    expect(screen.getByText(/The lower fare is refunded: USD 100.00 \(PENDING\)/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "View the booking" })).toHaveAttribute("href", "/bookings/flights/booking-1");
  });

  it("the same fare: nothing to pay, and the change can be confirmed", async () => {
    await renderPage();
    await findAndChoose();
    queue.push({ currency: "USD", current: { amount: 1000 }, proposed: { amount: 1000 }, difference: 0, outcome: "NO_PAYMENT" });

    fireEvent.click(screen.getByRole("button", { name: "Check the new price" }));

    expect(await screen.findByText(/nothing to pay or to get back/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Confirm the change" })).toBeInTheDocument();
  });

  it("FLT-27 higher fare: holds the change and shows the countdown and the card form for the difference", async () => {
    await higherFareToPayment();

    expect(mockFetch).toHaveBeenLastCalledWith("/flight-bookings/booking-1/change-flight", {
      method: "PATCH",
      json: { confirm: true, outboundFlightId: "flight-2" },
    });
    expect(screen.getByText("Pay the fare difference")).toBeInTheDocument();
    expect(screen.getByText(/costs USD 130.00 more/)).toBeInTheDocument();
    expect(screen.getByTestId("card-form")).toHaveAttribute("data-secret", "pi_change_secret");
    expect(screen.getByTestId("card-form")).toHaveAttribute("data-amount", "USD 130");
    expect(screen.getByTestId("countdown")).toHaveAttribute("data-expires", "2030-12-01T10:10:00.000Z");
    expect(screen.queryByText("Your flight was changed")).not.toBeInTheDocument();
  });

  it("FLT-27 higher fare: after Stripe accepts the card it follows the change until COMPLETED", async () => {
    await higherFareToPayment();
    queue.push({ ...PENDING, clientSecret: undefined }, { ...PENDING, clientSecret: undefined, status: "COMPLETED" });

    fireEvent.click(screen.getByRole("button", { name: "Stripe accepts the card" }));

    expect(await screen.findByText("Your flight was changed")).toBeInTheDocument();
    expect(screen.getByText("You paid the fare difference of USD 130.00.")).toBeInTheDocument();
    expect(mockFetch).toHaveBeenLastCalledWith("/flight-bookings/booking-1/changes/change-1");
    expect(mockFetch.mock.calls.filter((call) => call[0] === "/flight-bookings/booking-1/changes/change-1")).toHaveLength(2);
  });

  it("FLT-27 higher fare: a FAILED change says the booking was not changed and offers to choose again", async () => {
    await higherFareToPayment();
    queue.push({ ...PENDING, clientSecret: undefined, status: "FAILED", failureReason: "Paid after the hold ended" });

    fireEvent.click(screen.getByRole("button", { name: "Stripe accepts the card" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Your booking was not changed (Paid after the hold ended). Any amount taken from your card is refunded.",
    );
    fireEvent.click(screen.getByRole("button", { name: "Choose a flight again" }));
    expect(screen.getByRole("button", { name: "Find outbound flights" })).toBeInTheDocument();
    expect(screen.queryByText("You would pay USD 130.00 more.")).not.toBeInTheDocument();
  });

  it("FLT-27 higher fare: when the 10-minute hold runs out the card form is removed", async () => {
    await higherFareToPayment();

    fireEvent.click(screen.getByRole("button", { name: "Hold runs out" }));

    expect(screen.queryByTestId("card-form")).not.toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent("The 10 minutes to pay have ended, so the new seats were released.");
    expect(screen.getByRole("button", { name: "Choose a flight again" })).toBeInTheDocument();
  });

  it("FLT-27 higher fare: shows the backend's 409 when a change is already waiting for payment", async () => {
    await renderPage();
    await findAndChoose();
    queue.push(HIGHER_QUOTE);
    fireEvent.click(screen.getByRole("button", { name: "Check the new price" }));
    await screen.findByText("You would pay USD 130.00 more.");
    queue.push(new ApiError(409, "This booking already has a change waiting for payment"));

    fireEvent.click(screen.getByRole("button", { name: "Continue to payment" }));

    expect(await screen.findByText("This booking already has a change waiting for payment")).toBeInTheDocument();
    expect(screen.queryByTestId("card-form")).not.toBeInTheDocument();
  });

  it("shows the backend's message when the quote is refused", async () => {
    await renderPage();
    await findAndChoose();
    queue.push(new ApiError(400, "The new flight does not fly the same route"));

    fireEvent.click(screen.getByRole("button", { name: "Check the new price" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("The new flight does not fly the same route");
  });

  it("keeps the quote and shows the backend's 409 when the change fails", async () => {
    await renderPage();
    await findAndChoose();
    queue.push({ currency: "USD", current: { amount: 1000 }, proposed: { amount: 900 }, difference: -100, outcome: "REFUND_DIFFERENCE" });
    fireEvent.click(screen.getByRole("button", { name: "Check the new price" }));
    await screen.findByText("You get USD 100.00 back.");
    queue.push(new ApiError(409, "Not enough seats available on the new flight in this cabin"));

    fireEvent.click(screen.getByRole("button", { name: "Confirm the change" }));

    expect(await screen.findByText("Not enough seats available on the new flight in this cabin")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Confirm the change" })).toBeEnabled();
  });

  it("choosing another flight clears the old quote", async () => {
    await renderPage();
    await findAndChoose();
    queue.push({ currency: "USD", current: { amount: 1000 }, proposed: { amount: 900 }, difference: -100, outcome: "REFUND_DIFFERENCE" });
    fireEvent.click(screen.getByRole("button", { name: "Check the new price" }));
    await screen.findByText("You get USD 100.00 back.");

    fireEvent.click(screen.getByRole("button", { name: "Selected MS888" }));

    await waitFor(() => expect(screen.queryByText("You get USD 100.00 back.")).not.toBeInTheDocument());
    expect(screen.getByRole("button", { name: "Check the new price" })).toBeDisabled();
  });
});
