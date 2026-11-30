import { fireEvent, render, screen, waitFor } from "@testing-library/react";

import { ToastProvider } from "@/components/feedback";
import { ApiError, apiFetch } from "@/lib/api";

import { changeInput, ChangeFlight, searchQuery, type BookingData, type SearchFlight } from "./change-flight";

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

  it("a higher fare: shows what to pay but sends no change request", async () => {
    await renderPage();
    await findAndChoose();
    queue.push({ currency: "USD", current: { amount: 1000 }, proposed: { amount: 1130 }, difference: 130, outcome: "PAY_DIFFERENCE" });

    fireEvent.click(screen.getByRole("button", { name: "Check the new price" }));

    expect(await screen.findByText("You would pay USD 130.00 more.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Confirm the change" })).not.toBeInTheDocument();
    expect(screen.getByText(/Paying the difference by card is not available on this page yet/)).toBeInTheDocument();
    expect(mockFetch.mock.calls.some((call) => (call[1] as { method?: string } | undefined)?.method === "PATCH")).toBe(false);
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
