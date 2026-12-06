import { fireEvent, render, screen, waitFor } from "@testing-library/react";

import { ToastProvider } from "@/components/feedback";
import { ApiError, apiFetch } from "@/lib/api";

import { FlightBookingForm } from "./booking-form";
import { initialPassengers, type BookingLeg } from "./booking-rules";
import { SeatSelection, toSeatBody, validateSeats, type BookingSeats, type SeatPassenger } from "./seat-selection";

jest.mock("@/lib/api", () => {
  const actual = jest.requireActual("@/lib/api");
  return { ...actual, apiFetch: jest.fn() };
});
jest.mock("@/components/payments/hold-countdown", () => ({
  HoldCountdown: ({ holdExpiresAt }: { holdExpiresAt: string }) => <p>held until {holdExpiresAt}</p>,
}));
const push = jest.fn();
jest.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));
const mockFetch = apiFetch as jest.MockedFunction<typeof apiFetch>;

// GET /api/flight-bookings/:id/seats, fictional data.
const ADULT: SeatPassenger = { passengerId: "p1", firstName: "Test", lastName: "Adult", type: "ADULT", seatNumber: null };
const INFANT: SeatPassenger = { passengerId: "p3", firstName: "Test", lastName: "Infant", type: "INFANT", seatNumber: null };
const CHILD: SeatPassenger = { passengerId: "p2", firstName: "Test", lastName: "Child", type: "CHILD", seatNumber: null };

const seatsData = (over: Partial<BookingSeats> = {}): BookingSeats => ({
  bookingId: "b1",
  status: "PENDING_PAYMENT",
  tripType: "ONE_WAY",
  holdExpiresAt: "2099-12-10T08:10:00.000Z",
  canSelect: true,
  passengers: [ADULT, INFANT, CHILD],
  occupiedSeats: ["2C", "12A"],
  ...over,
});

/** Answers GET :id/seats with `seats` and PATCH :id/seat with `patch`. */
function backend(seats: () => unknown, patch: () => unknown = () => ({})) {
  mockFetch.mockImplementation(async (path: string, init?: { method?: string }) => {
    if (path === "/flight-bookings/b1/seats") return seats();
    if (path === "/flight-bookings/b1/seat" && init?.method === "PATCH") return patch();
    throw new Error(`Unexpected request: ${path}`);
  });
}

const onContinue = jest.fn();

async function renderStep() {
  render(
    <ToastProvider>
      <SeatSelection bookingId="b1" searchHref="/flights" onContinue={onContinue} />
    </ToastProvider>,
  );
  await screen.findByText("Choose your seats (optional)");
}

const seat = (name: string, value: string) =>
  fireEvent.change(screen.getByLabelText(new RegExp(`^Seat for ${name}`)), { target: { value } });
const save = () => fireEvent.click(screen.getByRole("button", { name: "Save seats and continue" }));

beforeEach(() => {
  mockFetch.mockReset();
  push.mockReset();
  onContinue.mockReset();
});

describe("SeatSelection (FLT-17, FLT-28)", () => {
  it("loads GET :id/seats: a seat field per adult and child, none for an infant, the taken seats and the hold timer", async () => {
    backend(() => seatsData());
    await renderStep();
    expect(mockFetch).toHaveBeenCalledWith("/flight-bookings/b1/seats");
    expect(screen.getByLabelText(/^Seat for Test Adult/)).toBeInTheDocument();
    expect(screen.getByLabelText(/^Seat for Test Child/)).toBeInTheDocument();
    expect(screen.queryByLabelText(/^Seat for Test Infant/)).not.toBeInTheDocument();
    expect(screen.getByText(/infants sit on an adult's lap, so no seat is needed/)).toBeInTheDocument();
    expect(screen.getByText("Already taken on your flight: 2C, 12A.")).toBeInTheDocument();
    expect(screen.getByText("held until 2099-12-10T08:10:00.000Z")).toBeInTheDocument();
  });

  it("prefills seats already chosen (e.g. after a reload)", async () => {
    backend(() => seatsData({ passengers: [{ ...ADULT, seatNumber: "4D" }] }));
    await renderStep();
    expect(screen.getByLabelText(/^Seat for Test Adult/)).toHaveValue("4D");
  });

  it("saves the seats with PATCH :id/seat (upper case, infants left out), then continues", async () => {
    backend(() => seatsData());
    await renderStep();
    seat("Test Adult", "14a");
    seat("Test Child", "14B");
    save();
    await waitFor(() => expect(onContinue).toHaveBeenCalledTimes(1));
    expect(mockFetch).toHaveBeenCalledWith("/flight-bookings/b1/seat", {
      method: "PATCH",
      json: {
        passengers: [
          { passengerId: "p1", seatNumber: "14A" },
          { passengerId: "p2", seatNumber: "14B" },
        ],
      },
    });
    expect(await screen.findByText("Seats saved")).toBeInTheDocument();
  });

  it("checks the seats before sending: required, row + letter, not taken, not chosen twice", async () => {
    backend(() => seatsData());
    await renderStep();
    seat("Test Adult", "A12");
    save();
    expect(await screen.findByText("Use a row number and a letter, for example 12A.")).toBeInTheDocument();
    expect(screen.getByText("Enter a seat, for example 12A.")).toBeInTheDocument();

    seat("Test Adult", "12A");
    save();
    expect(await screen.findByText("12A is already taken. Choose another seat.")).toBeInTheDocument();
    expect(mockFetch).toHaveBeenCalledTimes(1); // only the GET

    expect(validateSeats([ADULT, CHILD], { p1: "3C", p2: "3c" })).toEqual({
      "seat.1": ["3C is already chosen for another passenger."],
    });
  });

  it("a seat taken meanwhile (409) shows the message and reloads the taken seats", async () => {
    let loads = 0;
    backend(
      () => {
        loads += 1;
        return seatsData({ passengers: [ADULT], occupiedSeats: loads === 1 ? [] : ["1A"] });
      },
      () => {
        throw new ApiError(409, "One or more selected seats are already occupied");
      },
    );
    await renderStep();
    expect(screen.getByText("No seats are taken on your flight yet.")).toBeInTheDocument();
    seat("Test Adult", "1A");
    save();
    expect(await screen.findByRole("alert")).toHaveTextContent("One or more selected seats are already occupied");
    expect(await screen.findByText("Already taken on your flight: 1A.")).toBeInTheDocument();
    expect(onContinue).not.toHaveBeenCalled();
    expect(screen.getByLabelText(/^Seat for Test Adult/)).toHaveValue("1A");
  });

  it("GEN-02: backend field errors go next to the right passenger (request index counts seated passengers only)", async () => {
    backend(
      () => seatsData(),
      () => {
        throw new ApiError(400, "Validation failed", {
          "passengers.1.seatNumber": ["seatNumber must use a row number and uppercase letter, for example 12A"],
        });
      },
    );
    await renderStep();
    seat("Test Adult", "1B");
    seat("Test Child", "1D");
    save();
    const message = await screen.findByText("seatNumber must use a row number and uppercase letter, for example 12A");
    expect(screen.getByLabelText(/^Seat for Test Child/)).toHaveAccessibleDescription(
      expect.stringContaining(message.textContent!),
    );
  });

  it("'Skip' continues without saving", async () => {
    backend(() => seatsData());
    await renderStep();
    fireEvent.click(screen.getByRole("button", { name: "Skip, continue without seats" }));
    expect(onContinue).toHaveBeenCalledTimes(1);
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  it("a round trip says the same seat number is used on both flights", async () => {
    backend(() => seatsData({ tripType: "ROUND_TRIP" }));
    await renderStep();
    expect(screen.getByText(/The same seat number is used on both flights/)).toBeInTheDocument();
    expect(screen.getByText("Already taken on your flights: 2C, 12A.")).toBeInTheDocument();
  });

  it("when seats can no longer be chosen (hold ended or paid), only 'Skip' is offered", async () => {
    backend(() => seatsData({ canSelect: false }));
    await renderStep();
    expect(screen.getByText(/Seats can only be chosen while your seats are held/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Save seats and continue" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Skip, continue without seats" }));
    expect(onContinue).toHaveBeenCalledTimes(1);
  });

  it("GEN-16: if the seats can't be loaded, offers 'Try again' and 'Skip'", async () => {
    let loads = 0;
    backend(() => {
      loads += 1;
      if (loads === 1) throw new ApiError(500, "Server error");
      return seatsData();
    });
    render(
      <ToastProvider>
        <SeatSelection bookingId="b1" searchHref="/flights" onContinue={onContinue} />
      </ToastProvider>,
    );
    expect(await screen.findByText("We couldn't load the seats")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Skip, continue without seats" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("Choose your seats (optional)")).toBeInTheDocument();
  });

  it("toSeatBody sends every adult and child in booking order", () => {
    expect(toSeatBody([INFANT, CHILD, ADULT], { p2: " 4d ", p1: "4C" })).toEqual({
      passengers: [
        { passengerId: "p2", seatNumber: "4D" },
        { passengerId: "p1", seatNumber: "4C" },
      ],
    });
  });
});

describe("FlightBookingForm with the seat step (FLT-17)", () => {
  const LEG: BookingLeg = {
    id: "f1",
    label: "Outbound",
    flightNumber: "MS901",
    airlineName: "EgyptAir",
    from: "CAI",
    to: "DXB",
    departureTime: "2099-12-10T08:00:00.000Z",
    arrivalTime: "2099-12-10T11:00:00.000Z",
    departureTimezone: "Africa/Cairo",
    arrivalTimezone: "Asia/Dubai",
    departureDate: "2099-12-10",
    fare: 200,
    seatsRemaining: 5,
    freeBags: 1,
    maxBagWeightKg: 23,
    extraBagPrice: 40,
    maxExtraBagsPerPassenger: 2,
  };

  it("after the hold, shows the seat step; 'Skip' opens the checkout summary", async () => {
    mockFetch.mockImplementation(async (path: string) => {
      if (path === "/flight-bookings") return { _id: "b1", passengers: [{ _id: "p1", type: "ADULT" }] };
      if (path === "/flight-bookings/b1/seats") return seatsData({ passengers: [ADULT] });
      throw new Error(`Unexpected request: ${path}`);
    });
    render(
      <ToastProvider>
        <FlightBookingForm
          legs={[LEG]}
          cabinClass="ECONOMY"
          cabinName="Economy"
          initialPassengers={initialPassengers("1")}
          backHref="/flights"
        />
      </ToastProvider>,
    );
    const fill = (label: RegExp, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
    fill(/^Passenger 1 first name/, "Mariam");
    fill(/^Passenger 1 last name/, "Mashoud");
    fill(/^Passenger 1 date of birth/, "1990-05-20");
    fill(/^Passenger 1 passport or ID number/, "A123451");
    fireEvent.click(screen.getByRole("button", { name: "Continue to checkout" }));

    expect(await screen.findByText("Choose your seats (optional)")).toBeInTheDocument();
    expect(push).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Skip, continue without seats" }));
    expect(push).toHaveBeenCalledWith("/checkout/flight/b1/summary");
  });
});
