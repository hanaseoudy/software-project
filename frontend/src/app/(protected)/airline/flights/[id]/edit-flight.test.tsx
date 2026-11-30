import { fireEvent, render, screen, waitFor } from "@testing-library/react";

import { ToastProvider } from "@/components/feedback";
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

beforeEach(() => mockFetch.mockReset());

async function renderPage(flight: FlightDetails = FLIGHT) {
  mockFetch.mockResolvedValueOnce(flight as never);
  render(
    <ToastProvider>
      <EditFlight flightId="flight-1" />
    </ToastProvider>,
  );
  await screen.findByRole("heading", { name: "Flight MS777" });
}

describe("validateTimes (FLT-03, FLT-05)", () => {
  const ok = { departureTime: "2099-12-05T10:00", arrivalTime: "2099-12-05T16:00" };

  it("accepts the loaded times", () => {
    expect(validateTimes(ok, FLIGHT, NOW)).toEqual({});
  });

  it("compares arrival and departure in UTC, not as local clock times", () => {
    // 16:00 in New York is 21:00 UTC, so it is after a 10:00 Cairo departure (08:00 UTC).
    expect(validateTimes(ok, FLIGHT, NOW).arrivalTime).toBeUndefined();
    // 02:00 in New York is 07:00 UTC, before the 08:00 UTC departure.
    expect(validateTimes({ ...ok, arrivalTime: "2099-12-05T02:00" }, FLIGHT, NOW).arrivalTime).toBeDefined();
  });

  it("rejects an arrival equal to the departure instant", () => {
    // Cairo 10:00 = 08:00 UTC = 03:00 in New York (UTC-5).
    expect(validateTimes({ ...ok, arrivalTime: "2099-12-05T03:00" }, FLIGHT, NOW).arrivalTime).toBeDefined();
    expect(validateTimes({ ...ok, arrivalTime: "2099-12-05T03:01" }, FLIGHT, NOW).arrivalTime).toBeUndefined();
  });

  it("rejects a departure in the past", () => {
    expect(validateTimes(ok, FLIGHT, Date.UTC(2100, 0, 1)).departureTime).toEqual([
      "The departure time cannot be in the past.",
    ]);
  });

  it("requires both times", () => {
    expect(validateTimes({ departureTime: "", arrivalTime: "" }, FLIGHT, NOW)).toEqual({
      departureTime: ["Enter the departure date and time."],
      arrivalTime: ["Enter the arrival date and time."],
    });
  });
});

describe("toTimesBody", () => {
  it("sends only the time that changed", () => {
    expect(toTimesBody({ departureTime: "2099-12-05T11:00", arrivalTime: "2099-12-05T16:00" }, FLIGHT)).toEqual({
      departureTime: "2099-12-05T11:00",
    });
    expect(toTimesBody({ departureTime: "2099-12-05T10:00", arrivalTime: "2099-12-05T16:00" }, FLIGHT)).toEqual({});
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
    expect(screen.getByLabelText(/^Departure \(CAI time\)/)).toHaveValue("2099-12-05T10:00");
    expect(screen.getByLabelText(/^Arrival \(JFK time\)/)).toHaveValue("2099-12-05T16:00");
    expect(screen.getByLabelText(/^Economy price/)).toHaveValue("400");
    expect(screen.getByText(/Now USD 400.00, 100 seats \(30 booked or held, 70 left\)/)).toBeInTheDocument();
  });

  it("shows an error with a retry when the flight cannot be loaded", async () => {
    mockFetch.mockRejectedValueOnce(new ApiError(404, "Flight not found"));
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
    mockFetch.mockResolvedValueOnce({} as never); // PATCH
    mockFetch.mockResolvedValueOnce({ ...FLIGHT, departureLocalTime: "2099-12-05T11:30:00" } as never); // reload

    fireEvent.click(screen.getByRole("button", { name: "Save times" }));

    await waitFor(() =>
      expect(mockFetch).toHaveBeenCalledWith("/flights/flight-1", {
        method: "PATCH",
        json: { departureTime: "2099-12-05T11:30" },
      }),
    );
    expect(await screen.findByLabelText(/^Departure \(CAI time\)/)).toHaveValue("2099-12-05T11:30");
  });

  it("does not send times when nothing changed", async () => {
    await renderPage();

    fireEvent.click(screen.getByRole("button", { name: "Save times" }));

    expect(screen.getByText("Change a time first, there is nothing to save.")).toBeInTheDocument();
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  it("does not send an arrival before the departure", async () => {
    await renderPage();
    fireEvent.change(screen.getByLabelText(/^Arrival \(JFK time\)/), { target: { value: "2099-12-05T01:00" } });

    fireEvent.click(screen.getByRole("button", { name: "Save times" }));

    expect(screen.getByText("The arrival must be after the departure (compared in UTC).")).toBeInTheDocument();
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  it("GEN-02: shows the backend's time error next to the field and keeps the form", async () => {
    await renderPage();
    fireEvent.change(screen.getByLabelText(/^Departure \(CAI time\)/), { target: { value: "2099-12-05T11:30" } });
    mockFetch.mockRejectedValueOnce(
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
    mockFetch.mockResolvedValueOnce({} as never);
    mockFetch.mockResolvedValueOnce(FLIGHT as never);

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
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  it("shows a 409 from the backend for the seats next to the cabin's seats field", async () => {
    await renderPage();
    fireEvent.change(screen.getByLabelText(/^Economy seats/), { target: { value: "31" } });
    mockFetch.mockRejectedValueOnce(new ApiError(409, "Seat counts changed during the update"));

    fireEvent.click(screen.getByRole("button", { name: "Save Economy cabin" }));

    const form = screen.getByRole("form", { name: "Economy cabin" });
    expect(await screen.findByText("Seat counts changed during the update")).toBeInTheDocument();
    expect(form).toContainElement(screen.getByText("Seat counts changed during the update"));
  });

  it("GEN-03: asks for confirmation before cancelling and sends nothing until confirmed", async () => {
    await renderPage();

    fireEvent.click(screen.getByRole("button", { name: "Cancel flight" }));

    expect(await screen.findByText("Cancel flight MS777?")).toBeInTheDocument();
    expect(mockFetch).toHaveBeenCalledTimes(1); // only the load
    fireEvent.click(screen.getByRole("button", { name: "Keep the flight" }));
    await waitFor(() => expect(screen.queryByText("Cancel flight MS777?")).not.toBeInTheDocument());
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  it("cancels the flight with POST /cancel and confirm true, then shows it as cancelled", async () => {
    await renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Cancel flight" }));
    await screen.findByText("Cancel flight MS777?");
    mockFetch.mockResolvedValueOnce({} as never);
    mockFetch.mockResolvedValueOnce({ ...FLIGHT, status: "CANCELLED" } as never);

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
    mockFetch.mockRejectedValueOnce(new ApiError(403, "You do not have permission to modify this flight"));

    fireEvent.click(screen.getByRole("button", { name: "Yes, cancel the flight" }));

    expect(await screen.findByText("You do not have permission to modify this flight")).toBeInTheDocument();
    expect(screen.getByText("Cancel flight MS777?")).toBeInTheDocument();
  });
});
