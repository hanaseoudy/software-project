import { render, screen, within } from "@testing-library/react";

import { ApiError } from "@/lib/api";

import { bookHref, describeRules, FlightDetails, formatBaggage, formatDuration, type FlightDetailsData } from "./flight-details";
import FlightDetailsPage from "./page";

const serverFetch = jest.fn();
jest.mock("@/lib/api/server", () => ({ serverFetch: (...args: unknown[]) => serverFetch(...args) }));
const notFound = jest.fn(() => {
  throw new Error("NEXT_NOT_FOUND");
});
jest.mock("next/navigation", () => ({
  notFound: () => notFound(),
  useRouter: () => ({ push: jest.fn(), refresh: jest.fn(), back: jest.fn() }),
}));

// Cairo 10:00 (UTC+2) = 08:00 UTC; New York 16:00 (UTC-5) = 21:00 UTC; 13 hours.
const FLIGHT: FlightDetailsData = {
  _id: "flight-1",
  flightNumber: "MS777",
  status: "SCHEDULED",
  airline: { name: "EgyptAir", code: "MS" },
  departureAirport: { iataCode: "CAI", name: "Cairo International", city: "Cairo", timezone: "Africa/Cairo" },
  arrivalAirport: { iataCode: "JFK", name: "John F. Kennedy", city: "New York", timezone: "America/New_York" },
  departureTime: "2030-12-05T08:00:00.000Z",
  arrivalTime: "2030-12-05T21:00:00.000Z",
  cabins: [
    { cabinId: "c-eco", cabinClass: "ECONOMY", totalSeats: 100, seatsRemaining: 1, price: 400, currency: "USD", freeBags: 2, maxBagWeightKg: 23 },
    { cabinId: "c-biz", cabinClass: "BUSINESS", totalSeats: 20, seatsRemaining: 0, price: 1500, currency: "USD", freeBags: 0, maxBagWeightKg: 32 },
  ],
  cancellationPolicy: {
    rules: [
      { daysBeforeDeparture: 2, refundPercent: 20 },
      { daysBeforeDeparture: 14, refundPercent: 100 },
    ],
  },
};

beforeEach(() => {
  serverFetch.mockReset();
  notFound.mockClear();
});

describe("helpers", () => {
  it("formatDuration comes from the UTC instants", () => {
    expect(formatDuration(FLIGHT.departureTime, FLIGHT.arrivalTime)).toBe("13 h");
    expect(formatDuration("2030-12-05T08:00:00Z", "2030-12-05T10:30:00Z")).toBe("2 h 30 min");
    expect(formatDuration("2030-12-05T08:00:00Z", "2030-12-05T08:45:00Z")).toBe("45 min");
  });

  it("formatBaggage handles none, one and many bags", () => {
    expect(formatBaggage(0, 23)).toBe("No free bags");
    expect(formatBaggage(1, 23)).toBe("1 free bag of up to 23 kg each");
    expect(formatBaggage(2, 23)).toBe("2 free bags of up to 23 kg each");
  });

  it("describeRules lists the highest threshold first", () => {
    expect(describeRules(FLIGHT.cancellationPolicy!.rules!)).toEqual([
      "14 or more days before departure: 100% refund",
      "2 or more days before departure: 20% refund",
    ]);
  });

  it("bookHref carries the flight and the cabin", () => {
    expect(bookHref("flight-1", "PREMIUM_ECONOMY")).toBe("/flights/book?flight=flight-1&cabin=PREMIUM_ECONOMY");
  });
});

describe("FLT-2: flight details (FLT-17, GEN-06)", () => {
  it("shows the airline, the number, the airports and each time in its airport's zone", () => {
    render(<FlightDetails flight={FLIGHT} flightId="flight-1" />);

    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("EgyptAir Flight MS777");
    expect(screen.getByText("Cairo International (CAI), Cairo")).toBeInTheDocument();
    expect(screen.getByText("Thu 5 Dec 2030, 10:00 GMT+2")).toBeInTheDocument();
    expect(screen.getByText("Thu 5 Dec 2030, 16:00 GMT-5")).toBeInTheDocument();
    expect(screen.getByText("13 h")).toBeInTheDocument();
  });

  it("shows each cabin's price, seats left and baggage", () => {
    render(<FlightDetails flight={FLIGHT} flightId="flight-1" />);

    expect(screen.getByText("USD 400.00 per passenger")).toBeInTheDocument();
    expect(screen.getByText("1 seat left")).toBeInTheDocument();
    expect(screen.getByText("2 free bags of up to 23 kg each")).toBeInTheDocument();
    expect(screen.getByText("No free bags")).toBeInTheDocument();
  });

  it("a Book button for a cabin with seats links to the booking page, a sold out cabin has none", () => {
    render(<FlightDetails flight={FLIGHT} flightId="flight-1" />);

    expect(screen.getByRole("link", { name: "Book Economy" })).toHaveAttribute(
      "href",
      "/flights/book?flight=flight-1&cabin=ECONOMY",
    );
    expect(screen.queryByRole("link", { name: "Book Business" })).not.toBeInTheDocument();
    expect(screen.getByText("Sold out")).toBeInTheDocument();
    expect(screen.getByText("No seats left")).toBeInTheDocument();
  });

  it("shows the airline's cancellation tiers", () => {
    render(<FlightDetails flight={FLIGHT} flightId="flight-1" />);

    const tiers = screen.getByText("14 or more days before departure: 100% refund").closest("ul")!;
    expect(within(tiers).getAllByRole("listitem")).toHaveLength(2);
  });

  it("says a 0% refund when the airline has no tiers", () => {
    render(<FlightDetails flight={{ ...FLIGHT, cancellationPolicy: { rules: [] } }} flightId="flight-1" />);

    expect(screen.getByText(/no cancellation tiers, so a cancellation gets a 0% refund/)).toBeInTheDocument();
  });

  it("FLT-30: a cancelled flight cannot be booked", () => {
    render(<FlightDetails flight={{ ...FLIGHT, status: "CANCELLED" }} flightId="flight-1" />);

    expect(screen.getByText("This flight cannot be booked")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /^Book / })).not.toBeInTheDocument();
  });

  it("says when the flight has no cabins", () => {
    render(<FlightDetails flight={{ ...FLIGHT, cabins: [] }} flightId="flight-1" />);

    expect(screen.getByText("This flight has no cabins to book yet.")).toBeInTheDocument();
  });
});

describe("/flights/[id] page", () => {
  it("loads the flight with GET /flights/:id and renders it", async () => {
    serverFetch.mockResolvedValue(FLIGHT);

    render(await FlightDetailsPage({ params: Promise.resolve({ id: "flight-1" }) }));

    expect(serverFetch).toHaveBeenCalledWith("/flights/flight-1");
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Flight MS777");
  });

  it("shows the 404 page for a flight that does not exist and for a bad id", async () => {
    serverFetch.mockRejectedValue(new ApiError(404, "Flight not found"));
    await expect(FlightDetailsPage({ params: Promise.resolve({ id: "nope" }) })).rejects.toThrow("NEXT_NOT_FOUND");

    serverFetch.mockRejectedValue(new ApiError(400, "Invalid flight ID format"));
    await expect(FlightDetailsPage({ params: Promise.resolve({ id: "x" }) })).rejects.toThrow("NEXT_NOT_FOUND");
    expect(notFound).toHaveBeenCalledTimes(2);
  });

  it("shows an error with a way back for other errors, and does not re-throw", async () => {
    serverFetch.mockRejectedValue(new ApiError(500, "Server error"));

    render(await FlightDetailsPage({ params: Promise.resolve({ id: "flight-1" }) }));

    expect(screen.getByText("We couldn't load this flight")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Back to flights/ })).toHaveAttribute("href", "/flights");
  });
});
