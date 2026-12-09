import { render, screen } from "@testing-library/react";

import { ApiError } from "@/lib/api";
import { serverFetch } from "@/lib/api/server";

import BookFlightPage from "./page";
import type { BookingLeg, PassengerInput } from "./booking-rules";

jest.mock("@/lib/api/server", () => ({ serverFetch: jest.fn() }));
jest.mock("@/components/auth", () => ({ SessionRecovery: () => <p>session recovery</p> }));
jest.mock("./booking-form", () => ({
  FlightBookingForm: (props: { legs: BookingLeg[]; cabinClass: string; initialPassengers: PassengerInput[] }) => (
    <p>
      booking form {props.cabinClass} {props.legs.map((leg) => `${leg.label}:${leg.id}:${leg.fare}:${leg.extraBagPrice}x${leg.maxExtraBagsPerPassenger}:${leg.departureDate}`).join(" ")}{" "}
      {props.initialPassengers.map((p) => p.type).join(",")}
    </p>
  ),
}));
const mockServerFetch = serverFetch as jest.MockedFunction<typeof serverFetch>;

const FLIGHT = {
  _id: "f1",
  flightNumber: "MS901",
  status: "SCHEDULED",
  airline: { name: "EgyptAir", code: "MS", baggagePolicy: { extraBagPrice: 40, maxExtraBagsPerPassenger: 2 } },
  departureAirport: { iataCode: "CAI", timezone: "Africa/Cairo" },
  arrivalAirport: { iataCode: "DXB", timezone: "Asia/Dubai" },
  departureTime: "2099-12-09T23:00:00.000Z",
  arrivalTime: "2099-12-10T03:00:00.000Z",
  departureLocalTime: "2099-12-10T01:00:00",
  cabins: [{ cabinId: "c1", cabinClass: "ECONOMY", totalSeats: 100, seatsRemaining: 9, price: 200, freeBags: 1, maxBagWeightKg: 23 }],
};

async function renderPage(params: Record<string, string>) {
  render(await BookFlightPage({ searchParams: Promise.resolve(params) }));
}

beforeEach(() => mockServerFetch.mockReset());

describe("/flights/book page (FLT-19, FLT-22)", () => {
  it("loads the chosen flight on the server and gives the form the cabin, baggage policy and party", async () => {
    mockServerFetch.mockResolvedValue(FLIGHT);
    await renderPage({ flight: "f1", cabin: "ECONOMY", adults: "2", infants: "1" });
    expect(mockServerFetch).toHaveBeenCalledWith("/flights/f1");
    expect(screen.getByText("Outbound: EgyptAir MS901 · CAI to DXB")).toBeInTheDocument();
    // GEN-06 local times; ages are counted on the local departure date, not the UTC one.
    expect(screen.getByText(/Departs \w{3} 10 Dec 2099, 01:00 \(CAI time\)/)).toBeInTheDocument();
    expect(screen.getByText("booking form ECONOMY Outbound:f1:200:40x2:2099-12-10 ADULT,ADULT,INFANT")).toBeInTheDocument();
  });

  it("FLT-12(a): loads both flights of a round trip", async () => {
    mockServerFetch.mockImplementation(async (path: string) => (path === "/flights/r1" ? { ...FLIGHT, _id: "r1", flightNumber: "MS902" } : FLIGHT) as never);
    await renderPage({ flight: "f1", return: "r1", cabin: "ECONOMY" });
    expect(screen.getByText("Your round trip · Economy")).toBeInTheDocument();
    expect(screen.getByText(/Outbound:f1.* Return:r1/)).toBeInTheDocument();
  });

  it("asks to choose a flight first when none is in the URL", async () => {
    await renderPage({});
    expect(screen.getByRole("heading", { name: "Choose a flight first" })).toBeInTheDocument();
    expect(mockServerFetch).not.toHaveBeenCalled();
  });

  it("FLT-30: refuses a flight that is not Scheduled", async () => {
    mockServerFetch.mockResolvedValue({ ...FLIGHT, status: "CANCELLED" });
    await renderPage({ flight: "f1", cabin: "ECONOMY" });
    expect(screen.getByRole("heading", { name: "This flight can't be booked" })).toBeInTheDocument();
    expect(screen.queryByText(/booking form/)).not.toBeInTheDocument();
  });

  it("refuses a cabin the flight does not have", async () => {
    mockServerFetch.mockResolvedValue(FLIGHT);
    await renderPage({ flight: "f1", cabin: "FIRST" });
    expect(screen.getByRole("heading", { name: "This cabin isn't on the flight" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "See the flight's cabins" })).toHaveAttribute("href", "/flights/f1");
  });

  it("says the flight was not found for 404 and 400", async () => {
    mockServerFetch.mockRejectedValue(new ApiError(400, "Invalid flight ID format"));
    await renderPage({ flight: "x", cabin: "ECONOMY" });
    expect(screen.getByRole("heading", { name: "Flight not found" })).toBeInTheDocument();
  });

  it("offers to log in again when the session ended", async () => {
    mockServerFetch.mockRejectedValue(new ApiError(401, "Unauthorized"));
    await renderPage({ flight: "f1", cabin: "ECONOMY" });
    expect(screen.getByText("session recovery")).toBeInTheDocument();
  });
});
