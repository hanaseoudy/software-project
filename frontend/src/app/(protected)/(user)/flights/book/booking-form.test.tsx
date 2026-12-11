import { fireEvent, render, screen } from "@testing-library/react";

import { ApiError, apiFetch } from "@/lib/api";

import { FlightBookingForm } from "./booking-form";
import { initialPassengers, type BookingLeg } from "./booking-rules";

jest.mock("@/lib/api", () => {
  const actual = jest.requireActual("@/lib/api");
  return { ...actual, apiFetch: jest.fn() };
});
const push = jest.fn();
jest.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));
const mockFetch = apiFetch as jest.MockedFunction<typeof apiFetch>;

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

beforeEach(() => {
  mockFetch.mockReset();
  push.mockReset();
});

function renderForm(passengers = initialPassengers("1"), legs: BookingLeg[] = [LEG]) {
  render(<FlightBookingForm legs={legs} cabinClass="ECONOMY" cabinName="Economy" initialPassengers={passengers} backHref="/flights" />);
}

const fill = (label: string | RegExp, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });

function fillPassenger(n: number, dateOfBirth = "1990-05-20") {
  fill(new RegExp(`^Passenger ${n} first name`), "Mariam");
  fill(new RegExp(`^Passenger ${n} last name`), "Mashoud");
  fill(new RegExp(`^Passenger ${n} date of birth`), dateOfBirth);
  fill(new RegExp(`^Passenger ${n} passport or ID number`), `A12345${n}`);
}

const submit = () => fireEvent.click(screen.getByRole("button", { name: "Continue to checkout" }));

describe("FlightBookingForm (FLT-19, FLT-12 b, FLT-22)", () => {
  it("holds the seats with the passengers and their extra bags, then opens the checkout summary", async () => {
    mockFetch.mockResolvedValue({ _id: "b1" } as never);
    renderForm();
    fillPassenger(1);
    fill(/^Passenger 1 extra bags/, "2");
    fill(/^Passenger 1 extra bag 1 weight/, "20");
    fill(/^Passenger 1 extra bag 2 weight/, "10.5");
    // FLT-19: the baggage fee is added to the total.
    expect(screen.getByTestId("booking-total")).toHaveTextContent("USD 280.00");
    submit();

    await screen.findByRole("button", { name: "Continue to checkout" });
    expect(mockFetch).toHaveBeenCalledWith("/flight-bookings", {
      method: "POST",
      json: {
        outboundFlightId: "f1",
        tripType: "ONE_WAY",
        cabinClass: "ECONOMY",
        passengers: [
          {
            firstName: "Mariam",
            lastName: "Mashoud",
            type: "ADULT",
            dateOfBirth: "1990-05-20",
            documentType: "PASSPORT",
            documentNumber: "A123451",
            baggage: [
              { weightKg: 20, isExtra: true },
              { weightKg: 10.5, isExtra: true },
            ],
          },
        ],
      },
    });
    expect(push).toHaveBeenCalledWith("/checkout/flight/b1/summary");
  });

  it("FLT-12(b): checks each type against the date of birth before sending anything", () => {
    renderForm(initialPassengers("1", "1"));
    fillPassenger(1);
    fillPassenger(2, "2010-01-01");
    submit();
    expect(mockFetch).not.toHaveBeenCalled();
    expect(screen.getByLabelText(/^Passenger 2 type/)).toHaveAccessibleDescription(/years old, so they travel as an adult\./);
  });

  it("FLT-12(b): needs an adult and shows it for the whole booking", () => {
    renderForm(initialPassengers("1", "1"));
    fireEvent.click(screen.getByRole("button", { name: "Remove passenger 1" }));
    fillPassenger(1, "2018-01-01");
    submit();
    expect(screen.getByText("Add at least one adult: every booking needs one.")).toBeInTheDocument();
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it("adds passengers and prices an infant at 10% of the fare", () => {
    renderForm();
    expect(screen.getByTestId("booking-total")).toHaveTextContent("USD 200.00");
    fireEvent.click(screen.getByRole("button", { name: "Add a passenger" }));
    fill(/^Passenger 2 type/, "INFANT");
    expect(screen.getByTestId("booking-total")).toHaveTextContent("USD 220.00");
  });

  it("FLT-19: offers no more extra bags than the airline allows, or none at all", () => {
    renderForm();
    expect(screen.getByLabelText(/^Passenger 1 extra bags/).querySelectorAll("option")).toHaveLength(3);
  });

  it("says when the airline sells no extra bags", () => {
    renderForm(initialPassengers("1"), [{ ...LEG, maxExtraBagsPerPassenger: 0 }]);
    expect(screen.queryByLabelText(/^Passenger 1 extra bags/)).not.toBeInTheDocument();
    expect(screen.getByText("The airline does not sell extra bags on this trip.")).toBeInTheDocument();
  });

  it("FLT-22: when the seats were taken meanwhile, says nothing was held and offers another flight", async () => {
    mockFetch.mockRejectedValue(new ApiError(409, "Not enough seats available in the selected cabin"));
    renderForm();
    fillPassenger(1);
    submit();
    expect(await screen.findByText("Not enough seats available in the selected cabin. Nothing was held. Choose another flight or cabin and try again.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Choose another flight" })).toHaveAttribute("href", "/flights");
    expect(push).not.toHaveBeenCalled();
  });

  it("shows the backend's message, for example an unverified email (403)", async () => {
    mockFetch.mockRejectedValue(new ApiError(403, "Please verify your email address before booking"));
    renderForm();
    fillPassenger(1);
    submit();
    expect(await screen.findByText("Please verify your email address before booking")).toBeInTheDocument();
  });

  it("GEN-02: puts backend field errors next to the passenger's field", async () => {
    mockFetch.mockRejectedValue(new ApiError(400, "Validation failed", { "passengers.0.documentNumber": ["documentNumber should not be empty"] }));
    renderForm();
    fillPassenger(1);
    submit();
    expect(await screen.findByText("documentNumber should not be empty")).toBeInTheDocument();
    expect(screen.getByLabelText(/^Passenger 1 passport or ID number/)).toHaveAttribute("aria-invalid", "true");
  });
});
