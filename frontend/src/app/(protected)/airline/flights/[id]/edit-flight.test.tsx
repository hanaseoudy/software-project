import { fireEvent, render, screen, waitFor } from "@testing-library/react";

import { ToastProvider } from "@/components/feedback";
import { clearReferenceDataCache } from "@/components/reference-data/reference-data-api";
import { ApiError, apiFetch } from "@/lib/api";

import {
  EditFlight,
  toCabinBody,
  toTimesBody,
  validateCabinEdit,
  validateTimes,
  type FlightDetails,
} from "./edit-flight";

jest.mock("@/lib/api", () => {
  const actual = jest.requireActual("@/lib/api");
  return { ...actual, apiFetch: jest.fn() };
});

const mockFetch = apiFetch as jest.MockedFunction<typeof apiFetch>;

const FLIGHT: FlightDetails = {
  _id: "flight-1",
  flightNumber: "MS777",
  status: "SCHEDULED",
  departureAirport: { iataCode: "CAI", timezone: "Africa/Cairo" },
  arrivalAirport: { iataCode: "JFK", timezone: "America/New_York" },
  departureLocalTime: "2099-12-05T10:00:00",
  arrivalLocalTime: "2099-12-05T16:00:00",
  cabins: [
    { cabinId: "c-eco", cabinClass: "ECONOMY", totalSeats: 100, seatsRemaining: 70, price: 400, currency: "USD" },
    { cabinId: "c-biz", cabinClass: "BUSINESS", totalSeats: 20, seatsRemaining: 20, price: 1500, currency: "USD" },
  ],
};

const NOW = Date.UTC(2026, 10, 30);
const ZONES = { departure: "Africa/Cairo", arrival: "America/New_York" };
const AIRPORTS = [
  { id: "a1", iataCode: "CAI", name: "Cairo International", city: "Cairo", country: "Egypt", timezone: "Africa/Cairo" },
  { id: "a2", iataCode: "JFK", name: "John F. Kennedy", city: "New York", country: "USA", timezone: "America/New_York" },
  { id: "a3", iataCode: "LHR", name: "Heathrow", city: "London", country: "UK", timezone: "Europe/London" },
];

// The answers to the calls after the airport list, in order (a value, or an Error to reject with).
let queue: unknown[] = [];
const calls = () => mockFetch.mock.calls.filter((call) => call[0] !== "/airports");

beforeEach(() => {
  clearReferenceDataCache();
  mockFetch.mockReset();
  queue = [];
  mockFetch.mockImplementation((async (path: string) => {
    if (path === "/airports") return AIRPORTS;
    const next = queue.shift();
    if (next instanceof Error) throw next;
    return next;
  }) as never);
});

async function renderPage(flight: FlightDetails = FLIGHT) {
  queue.push(flight);
  render(
    <ToastProvider>
      <EditFlight flightId="flight-1" />
    </ToastProvider>,
  );
  await screen.findByRole("heading", { name: "Flight MS777" });
}

describe("validateTimes (FLT-03, FLT-05)", () => {
  const ok = {
    departureAirport: "CAI",
    arrivalAirport: "JFK",
    departureTime: "2099-12-05T10:00",
    arrivalTime: "2099-12-05T16:00",
  };

  it("accepts the loaded times", () => {
    expect(validateTimes(ok, FLIGHT, ZONES, NOW)).toEqual({});
  });

  it("compares arrival and departure in UTC, not as local clock times", () => {
    // 16:00 in New York is 21:00 UTC, so it is after a 10:00 Cairo departure (08:00 UTC).
    expect(validateTimes(ok, FLIGHT, ZONES, NOW).arrivalTime).toBeUndefined();
    // 02:00 in New York is 07:00 UTC, before the 08:00 UTC departure.
    expect(validateTimes({ ...ok, arrivalTime: "2099-12-05T02:00" }, FLIGHT, ZONES, NOW).arrivalTime).toBeDefined();
  });

  it("rejects an arrival equal to the departure instant", () => {
    // Cairo 10:00 = 08:00 UTC = 03:00 in New York (UTC-5).
    expect(validateTimes({ ...ok, arrivalTime: "2099-12-05T03:00" }, FLIGHT, ZONES, NOW).arrivalTime).toBeDefined();
    expect(validateTimes({ ...ok, arrivalTime: "2099-12-05T03:01" }, FLIGHT, ZONES, NOW).arrivalTime).toBeUndefined();
  });

  it("rejects a changed departure in the past", () => {
    const changed = { ...ok, departureTime: "2099-12-05T11:00" };
    expect(validateTimes(changed, FLIGHT, ZONES, Date.UTC(2100, 0, 1)).departureTime).toEqual([
      "The departure time cannot be in the past.",
    ]);
  });

  it("does not check the past when the departure was not changed, so the arrival can still be edited", () => {
    const onlyArrival = { ...ok, arrivalTime: "2099-12-05T17:00" };
    expect(validateTimes(onlyArrival, FLIGHT, ZONES, Date.UTC(2100, 0, 1)).departureTime).toBeUndefined();
  });

  it("rejects the same airport twice", () => {
    expect(validateTimes({ ...ok, arrivalAirport: "CAI" }, FLIGHT, ZONES, NOW).arrivalAirport).toEqual([
      "Departure and arrival airport cannot be the same.",
    ]);
  });

  it("requires both times", () => {
    expect(validateTimes({ ...ok, departureTime: "", arrivalTime: "" }, FLIGHT, ZONES, NOW)).toEqual({
      departureTime: ["Enter the departure date and time."],
      arrivalTime: ["Enter the arrival date and time."],
    });
  });
});

describe("toTimesBody", () => {
  const loaded = {
    departureAirport: "CAI",
    arrivalAirport: "JFK",
    departureTime: "2099-12-05T10:00",
    arrivalTime: "2099-12-05T16:00",
  };

  it("sends only the time that changed", () => {
    expect(toTimesBody({ ...loaded, departureTime: "2099-12-05T11:00" }, FLIGHT)).toEqual({
      departureTime: "2099-12-05T11:00",
    });
    expect(toTimesBody(loaded, FLIGHT)).toEqual({});
  });

  it("sends a changed airport together with its time, which the backend needs", () => {
    expect(toTimesBody({ ...loaded, arrivalAirport: "LHR" }, FLIGHT)).toEqual({
      arrivalAirport: "LHR",
      arrivalTime: "2099-12-05T16:00",
    });
  });
});

describe("validateCabinEdit (FLT-04, FLT-05)", () => {
  const eco = FLIGHT.cabins[0]; // 30 seats booked or held

  it("seats cannot go below booked + held, at the boundary", () => {
    expect(validateCabinEdit({ price: "400", totalSeats: "29" }, eco).totalSeats).toEqual([
      "30 seats are already booked or held, so the seats cannot go below 30.",
    ]);
    expect(validateCabinEdit({ price: "400", totalSeats: "30" }, eco)).toEqual({});
  });

  it("seats are a whole number of 1 or more and the price is more than 0", () => {
    expect(validateCabinEdit({ price: "400", totalSeats: "0" }, FLIGHT.cabins[1]).totalSeats).toBeDefined();
    expect(validateCabinEdit({ price: "400", totalSeats: "2.5" }, FLIGHT.cabins[1]).totalSeats).toBeDefined();
    expect(validateCabinEdit({ price: "0", totalSeats: "20" }, FLIGHT.cabins[1]).price).toBeDefined();
    expect(validateCabinEdit({ price: "0.01", totalSeats: "1" }, FLIGHT.cabins[1])).toEqual({});
  });

  it("sends only what changed", () => {
    expect(toCabinBody({ price: "450.5", totalSeats: "100" }, eco)).toEqual({ price: 450.5 });
    expect(toCabinBody({ price: "400", totalSeats: "120" }, eco)).toEqual({ totalSeats: 120 });
  });
});

describe("FLT-13: edit flight page", () => {
  it("loads the flight and shows its local times and cabins", async () => {
    await renderPage();

    expect(mockFetch).toHaveBeenCalledWith("/flights/flight-1");
    await waitFor(() => expect(screen.getByLabelText(/^Departure airport/)).toHaveValue("CAI"));
    expect(screen.getByLabelText(/^Departure \(CAI time\)/)).toHaveValue("2099-12-05T10:00");
    expect(screen.getByLabelText(/^Arrival \(JFK time\)/)).toHaveValue("2099-12-05T16:00");
    expect(screen.getByLabelText(/^Economy price/)).toHaveValue("400");
    expect(screen.getByText(/Now USD 400.00, 100 seats \(30 booked or held, 70 left\)/)).toBeInTheDocument();
  });

  it("shows an error with a retry when the flight cannot be loaded", async () => {
    queue.push(new ApiError(404, "Flight not found"));
    render(
      <ToastProvider>
        <EditFlight flightId="flight-1" />
      </ToastProvider>,
    );
    expect(await screen.findByText(/Flight not found/)).toBeInTheDocument();
  });

  it("FLT-30: a cancelled flight has no forms and no cancel button", async () => {
    await renderPage({ ...FLIGHT, status: "CANCELLED" });

    expect(screen.getByText("This flight cannot be edited")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Save times" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Cancel flight" })).not.toBeInTheDocument();
  });

  it("saves a changed departure with PATCH and reloads the flight", async () => {
    await renderPage();
    fireEvent.change(screen.getByLabelText(/^Departure \(CAI time\)/), { target: { value: "2099-12-05T11:30" } });
    queue.push({}); // PATCH
    queue.push({ ...FLIGHT, departureLocalTime: "2099-12-05T11:30:00" }); // reload

    fireEvent.click(screen.getByRole("button", { name: "Save times" }));

    await waitFor(() =>
      expect(mockFetch).toHaveBeenCalledWith("/flights/flight-1", {
        method: "PATCH",
        json: { departureTime: "2099-12-05T11:30" },
      }),
    );
    expect(await screen.findByLabelText(/^Departure \(CAI time\)/)).toHaveValue("2099-12-05T11:30");
  });

  it("changes an airport with its time in the new airport's zone and sends both", async () => {
    await renderPage();
    fireEvent.change(await screen.findByLabelText(/^Arrival airport/), { target: { value: "LHR" } });
    expect(screen.getByLabelText(/^Arrival \(LHR time\)/)).toBeInTheDocument();
    // London is UTC+0 in December: 10:00 there is 10:00 UTC, after the 08:00 UTC departure.
    fireEvent.change(screen.getByLabelText(/^Arrival \(LHR time\)/), { target: { value: "2099-12-05T10:00" } });
    queue.push({});
    queue.push(FLIGHT);

    fireEvent.click(screen.getByRole("button", { name: "Save times" }));

    await waitFor(() =>
      expect(mockFetch).toHaveBeenCalledWith("/flights/flight-1", {
        method: "PATCH",
        json: { arrivalAirport: "LHR", arrivalTime: "2099-12-05T10:00" },
      }),
    );
  });

  it("shows the backend's 409 when the airports are locked by a booking", async () => {
    await renderPage();
    fireEvent.change(await screen.findByLabelText(/^Arrival airport/), { target: { value: "LHR" } });
    fireEvent.change(screen.getByLabelText(/^Arrival \(LHR time\)/), { target: { value: "2099-12-05T10:00" } });
    queue.push(new ApiError(409, "Airports cannot be changed once the flight has bookings"));

    fireEvent.click(screen.getByRole("button", { name: "Save times" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Airports cannot be changed once the flight has bookings");
  });

  it("does not send the same airport twice", async () => {
    await renderPage();
    fireEvent.change(await screen.findByLabelText(/^Arrival airport/), { target: { value: "CAI" } });

    fireEvent.click(screen.getByRole("button", { name: "Save times" }));

    expect(screen.getByText("Departure and arrival airport cannot be the same.")).toBeInTheDocument();
    expect(calls()).toHaveLength(1);
  });

  it("GEN-14: saving one cabin keeps what was typed in the times form and the other cabin", async () => {
    await renderPage();
    fireEvent.change(screen.getByLabelText(/^Departure \(CAI time\)/), { target: { value: "2099-12-05T11:45" } });
    fireEvent.change(screen.getByLabelText(/^Business seats/), { target: { value: "22" } });
    fireEvent.change(screen.getByLabelText(/^Economy price/), { target: { value: "420" } });
    queue.push({});
    queue.push({
      ...FLIGHT,
      cabins: [{ ...FLIGHT.cabins[0], price: 420 }, FLIGHT.cabins[1]],
    });

    fireEvent.click(screen.getByRole("button", { name: "Save Economy cabin" }));

    await waitFor(() => expect(screen.getByText(/Now USD 420.00/)).toBeInTheDocument());
    expect(screen.getByLabelText(/^Departure \(CAI time\)/)).toHaveValue("2099-12-05T11:45");
    expect(screen.getByLabelText(/^Business seats/)).toHaveValue("22");
    expect(screen.queryByText("Loading the flight")).not.toBeInTheDocument();
  });

  it("does not send times when nothing changed", async () => {
    await renderPage();

    fireEvent.click(screen.getByRole("button", { name: "Save times" }));

    expect(screen.getByText("Change an airport or a time first, there is nothing to save.")).toBeInTheDocument();
    expect(calls()).toHaveLength(1);
  });

  it("does not send an arrival before the departure", async () => {
    await renderPage();
    fireEvent.change(screen.getByLabelText(/^Arrival \(JFK time\)/), { target: { value: "2099-12-05T01:00" } });

    fireEvent.click(screen.getByRole("button", { name: "Save times" }));

    expect(screen.getByText("The arrival must be after the departure (compared in UTC).")).toBeInTheDocument();
    expect(calls()).toHaveLength(1);
  });

  it("GEN-02: shows the backend's time error next to the field and keeps the form", async () => {
    await renderPage();
    fireEvent.change(screen.getByLabelText(/^Departure \(CAI time\)/), { target: { value: "2099-12-05T11:30" } });
    queue.push(
      new ApiError(400, "Validation failed", { departureTime: ["Departure time cannot be in the past."] }),
    );

    fireEvent.click(screen.getByRole("button", { name: "Save times" }));

    expect(await screen.findByText("Departure time cannot be in the past.")).toBeInTheDocument();
    expect(screen.getByLabelText(/^Departure \(CAI time\)/)).toHaveValue("2099-12-05T11:30");
  });

  it("saves a cabin's price and seats with PATCH on that cabin", async () => {
    await renderPage();
    fireEvent.change(screen.getByLabelText(/^Business price/), { target: { value: "1600" } });
    fireEvent.change(screen.getByLabelText(/^Business seats/), { target: { value: "24" } });
    queue.push({});
    queue.push(FLIGHT);

    fireEvent.click(screen.getByRole("button", { name: "Save Business cabin" }));

    await waitFor(() =>
      expect(mockFetch).toHaveBeenCalledWith("/flights/flight-1/cabins/c-biz", {
        method: "PATCH",
        json: { price: 1600, totalSeats: 24 },
      }),
    );
  });

  it("does not send seats below booked + held", async () => {
    await renderPage();
    fireEvent.change(screen.getByLabelText(/^Economy seats/), { target: { value: "29" } });

    fireEvent.click(screen.getByRole("button", { name: "Save Economy cabin" }));

    expect(
      screen.getByText("30 seats are already booked or held, so the seats cannot go below 30."),
    ).toBeInTheDocument();
    expect(calls()).toHaveLength(1);
  });

  it("shows a 409 from the backend for the seats next to the cabin's seats field", async () => {
    await renderPage();
    fireEvent.change(screen.getByLabelText(/^Economy seats/), { target: { value: "31" } });
    queue.push(new ApiError(409, "Seat counts changed during the update"));

    fireEvent.click(screen.getByRole("button", { name: "Save Economy cabin" }));

    const form = screen.getByRole("form", { name: "Economy cabin" });
    expect(await screen.findByText("Seat counts changed during the update")).toBeInTheDocument();
    expect(form).toContainElement(screen.getByText("Seat counts changed during the update"));
  });

  it("GEN-03: asks for confirmation before cancelling and sends nothing until confirmed", async () => {
    await renderPage();

    fireEvent.click(screen.getByRole("button", { name: "Cancel flight" }));

    expect(await screen.findByText("Cancel flight MS777?")).toBeInTheDocument();
    expect(calls()).toHaveLength(1); // only the load
    fireEvent.click(screen.getByRole("button", { name: "Keep the flight" }));
    await waitFor(() => expect(screen.queryByText("Cancel flight MS777?")).not.toBeInTheDocument());
    expect(calls()).toHaveLength(1);
  });

  it("cancels the flight with POST /cancel and confirm true, then shows it as cancelled", async () => {
    await renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Cancel flight" }));
    await screen.findByText("Cancel flight MS777?");
    queue.push({});
    queue.push({ ...FLIGHT, status: "CANCELLED" });

    fireEvent.click(screen.getByRole("button", { name: "Yes, cancel the flight" }));

    await waitFor(() =>
      expect(mockFetch).toHaveBeenCalledWith("/flights/flight-1/cancel", { method: "POST", json: { confirm: true } }),
    );
    expect(await screen.findByText("This flight cannot be edited")).toBeInTheDocument();
  });

  it("keeps the dialog open with the backend's message when cancelling fails", async () => {
    await renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Cancel flight" }));
    await screen.findByText("Cancel flight MS777?");
    queue.push(new ApiError(403, "You do not have permission to modify this flight"));

    fireEvent.click(screen.getByRole("button", { name: "Yes, cancel the flight" }));

    expect(await screen.findByText("You do not have permission to modify this flight")).toBeInTheDocument();
    expect(screen.getByText("Cancel flight MS777?")).toBeInTheDocument();
  });
});
