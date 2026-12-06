import { fireEvent, render, screen, waitFor } from "@testing-library/react";

import { ToastProvider } from "@/components/feedback";
import { ApiError, apiFetch } from "@/lib/api";

import { FlightBookingForm } from "./booking-form";
import { initialPassengers, type BookingLeg } from "./booking-rules";
import { SeatSelection, toSeatBody, validateSeats, type HeldPassenger } from "./seat-selection";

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

// Passengers of the POST /api/flight-bookings response, fictional data.
const ADULT: HeldPassenger = { _id: "p1", firstName: "Test", lastName: "Adult", type: "ADULT" };
const CHILD: HeldPassenger = { _id: "p2", firstName: "Test", lastName: "Child", type: "CHILD" };
const INFANT: HeldPassenger = { _id: "p3", firstName: "Test", lastName: "Infant", type: "INFANT" };

const onContinue = jest.fn();

function renderStep(passengers: HeldPassenger[] = [ADULT, INFANT, CHILD], roundTrip = false) {
  render(
    <ToastProvider>
      <SeatSelection
        bookingId="b1"
        passengers={passengers}
        holdExpiresAt="2099-12-10T08:10:00.000Z"
        roundTrip={roundTrip}
        searchHref="/flights"
        onContinue={onContinue}
      />
    </ToastProvider>,
  );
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
  it("asks a seat for each adult and child, none for an infant, and shows the hold timer", () => {
    renderStep();
    expect(screen.getByLabelText(/^Seat for Test Adult/)).toBeInTheDocument();
    expect(screen.getByLabelText(/^Seat for Test Child/)).toBeInTheDocument();
    expect(screen.queryByLabelText(/^Seat for Test Infant/)).not.toBeInTheDocument();
    expect(screen.getByText(/infants sit on an adult's lap, so no seat is needed/)).toBeInTheDocument();
    expect(screen.getByText("held until 2099-12-10T08:10:00.000Z")).toBeInTheDocument();
  });

  it("saves the seats with PATCH :id/seat (upper case, infants left out), then continues", async () => {
    mockFetch.mockResolvedValue({});
    renderStep();
    seat("Test Adult", "12a");
    seat("Test Child", "12B");
    save();
    await waitFor(() => expect(onContinue).toHaveBeenCalledTimes(1));
    expect(mockFetch).toHaveBeenCalledWith("/flight-bookings/b1/seat", {
      method: "PATCH",
      json: {
        passengers: [
          { passengerId: "p1", seatNumber: "12A" },
          { passengerId: "p2", seatNumber: "12B" },
        ],
      },
    });
    expect(await screen.findByText("Seats saved")).toBeInTheDocument();
  });

  it("checks the seats before sending: required, row + letter, not chosen twice", async () => {
    renderStep();
    seat("Test Adult", "A12");
    save();
    expect(await screen.findByText("Use a row number and a letter, for example 12A.")).toBeInTheDocument();
    expect(screen.getByText("Enter a seat, for example 12A.")).toBeInTheDocument();
    expect(mockFetch).not.toHaveBeenCalled();

    expect(validateSeats([ADULT, CHILD], { p1: "3C", p2: "3c" })).toEqual({
      "seat.1": ["3C is already chosen for another passenger."],
    });
  });

  it("a taken seat (409) shows the backend message and stays on the step", async () => {
    mockFetch.mockRejectedValue(new ApiError(409, "One or more selected seats are already occupied"));
    renderStep([ADULT]);
    seat("Test Adult", "1A");
    save();
    expect(await screen.findByRole("alert")).toHaveTextContent("One or more selected seats are already occupied");
    expect(onContinue).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Save seats and continue" })).toBeEnabled();
  });

  it("GEN-02: backend field errors go next to the right passenger (request index counts seated passengers only)", async () => {
    mockFetch.mockRejectedValue(
      new ApiError(400, "Validation failed", {
        "passengers.1.seatNumber": ["seatNumber must use a row number and uppercase letter, for example 12A"],
      }),
    );
    renderStep([ADULT, INFANT, CHILD]);
    seat("Test Adult", "1A");
    seat("Test Child", "1B");
    save();
    const message = await screen.findByText("seatNumber must use a row number and uppercase letter, for example 12A");
    expect(screen.getByLabelText(/^Seat for Test Child/)).toHaveAccessibleDescription(expect.stringContaining(message.textContent!));
  });

  it("'Skip' continues without sending anything", () => {
    renderStep();
    fireEvent.click(screen.getByRole("button", { name: "Skip, continue without seats" }));
    expect(onContinue).toHaveBeenCalledTimes(1);
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it("a round trip says the same seat number is used on both flights", () => {
    renderStep([ADULT], true);
    expect(screen.getByText(/The same seat number is used on both flights/)).toBeInTheDocument();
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
    mockFetch.mockResolvedValue({
      _id: "b1",
      holdExpiresAt: "2099-12-10T08:10:00.000Z",
      passengers: [{ _id: "p1", firstName: "Mariam", lastName: "Mashoud", type: "ADULT" }],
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
