import { fireEvent, render, screen, within } from "@testing-library/react";

import { ToastProvider } from "@/components/feedback";
import { ApiError, apiFetch } from "@/lib/api";

import { CreateFlightForm, cabinKey, toCabinBody, toFlightBody, validateCabins, validateFlight } from "./create-flight-form";

jest.mock("@/lib/api", () => {
  const actual = jest.requireActual("@/lib/api");
  return { ...actual, apiFetch: jest.fn() };
});

// The real picker loads GET /api/airports; here it is a plain select over two airports.
jest.mock("@/components/reference-data", () => {
  const airports = [
    { id: "a1", iataCode: "CAI", name: "Cairo International", city: "Cairo", country: "Egypt", timezone: "Africa/Cairo" },
    { id: "a2", iataCode: "DXB", name: "Dubai International", city: "Dubai", country: "UAE", timezone: "Asia/Dubai" },
  ];
  return {
    AirportPicker: ({ label, value, onChange, error, disabled }: {
      label: string;
      value: string;
      onChange: (value: string, airport?: (typeof airports)[number]) => void;
      error?: string | string[];
      disabled?: boolean;
    }) => (
      <label>
        {label}
        <select
          value={value}
          disabled={disabled}
          onChange={(event) => onChange(event.target.value, airports.find((a) => a.iataCode === event.target.value))}
        >
          <option value="">Select an airport</option>
          {airports.map((a) => (
            <option key={a.iataCode} value={a.iataCode}>
              {a.iataCode}
            </option>
          ))}
        </select>
        {error && <span role="alert">{Array.isArray(error) ? error.join(" ") : error}</span>}
      </label>
    ),
  };
});

const mockFetch = apiFetch as jest.MockedFunction<typeof apiFetch>;

const FLIGHT = { _id: "flight-1", flightNumber: "MS777" };

beforeEach(() => {
  mockFetch.mockReset();
});

function renderForm() {
  return render(
    <ToastProvider>
      <CreateFlightForm />
    </ToastProvider>,
  );
}

function fillFlight(over: Partial<Record<"number" | "from" | "to" | "dep" | "arr", string>> = {}) {
  const v = { number: "ms777", from: "CAI", to: "DXB", dep: "2099-12-05T10:00", arr: "2099-12-05T14:00", ...over };
  fireEvent.change(screen.getByLabelText(/^Flight number/), { target: { value: v.number } });
  fireEvent.change(screen.getByLabelText(/^Departure airport/), { target: { value: v.from } });
  fireEvent.change(screen.getByLabelText(/^Arrival airport/), { target: { value: v.to } });
  fireEvent.change(screen.getByLabelText(/^Departure date and time/), { target: { value: v.dep } });
  fireEvent.change(screen.getByLabelText(/^Arrival date and time/), { target: { value: v.arr } });
}

function cabinBox(label: string) {
  return screen.getByRole("group", { name: label });
}

function fillCabin(label: string, seats = "100", price = "250", bags = "1", kg = "23") {
  const box = cabinBox(label);
  fireEvent.click(within(box).getByRole("checkbox"));
  fireEvent.change(within(box).getByLabelText(/^Seats/), { target: { value: seats } });
  fireEvent.change(within(box).getByLabelText(/^Price/), { target: { value: price } });
  fireEvent.change(within(box).getByLabelText(/^Free bags/), { target: { value: bags } });
  fireEvent.change(within(box).getByLabelText(/^Maximum kg/), { target: { value: kg } });
}

function submit(name = "Create flight") {
  fireEvent.click(screen.getByRole("button", { name }));
}

describe("FLT-12: create flight page (FLT-03, FLT-04)", () => {
  it("FLT-03: asks for every flight field before anything is sent", () => {
    renderForm();

    submit();

    expect(screen.getByText(/Enter the flight number/)).toBeInTheDocument();
    expect(screen.getByText("Choose the departure airport.")).toBeInTheDocument();
    expect(screen.getByText("Choose the arrival airport.")).toBeInTheDocument();
    expect(screen.getByText("Choose the departure date and time.")).toBeInTheDocument();
    expect(screen.getByText("Choose the arrival date and time.")).toBeInTheDocument();
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it("GEN-06: shows which time zone each time is typed in once the airport is chosen", () => {
    renderForm();
    expect(screen.getAllByText(/Choose the airport first/)).toHaveLength(2);

    fireEvent.change(screen.getByLabelText(/^Departure airport/), { target: { value: "CAI" } });
    fireEvent.change(screen.getByLabelText(/^Arrival airport/), { target: { value: "DXB" } });

    expect(screen.getByText("Local time at CAI (Africa/Cairo).")).toBeInTheDocument();
    expect(screen.getByText("Local time at DXB (Asia/Dubai).")).toBeInTheDocument();
  });

  it("FLT-03: rejects identical airports", () => {
    renderForm();
    fillFlight({ to: "CAI" });
    fillCabin("Economy");

    submit();

    expect(screen.getByText("The departure and arrival airports must be different.")).toBeInTheDocument();
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it("FLT-03: rejects an arrival that is not after the departure, compared in UTC", () => {
    renderForm();
    // 10:00 in Dubai is 06:00 UTC; 07:00 in Cairo is 05:00 UTC, so the arrival is earlier.
    fillFlight({ dep: "2099-12-05T10:00", arr: "2099-12-05T07:00" });
    fillCabin("Economy");

    submit();

    expect(screen.getByText(/The arrival must be after the departure/)).toBeInTheDocument();
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it("FLT-03: rejects a departure in the past", () => {
    renderForm();
    fillFlight({ dep: "2020-01-01T10:00", arr: "2020-01-01T14:00" });
    fillCabin("Economy");

    submit();

    expect(screen.getByText("The departure cannot be in the past.")).toBeInTheDocument();
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it("FLT-04: checks the seats, price, free bags and weight of a switched-on cabin", () => {
    renderForm();
    fillFlight();
    fillCabin("Business", "0", "0", "-1", "0");

    submit();

    expect(screen.getByText("Seats must be a whole number of at least 1.")).toBeInTheDocument();
    expect(screen.getByText(/The price must be more than 0/)).toBeInTheDocument();
    expect(screen.getByText(/Free bags must be a whole number/)).toBeInTheDocument();
    expect(screen.getByText("The weight must be more than 0 kg.")).toBeInTheDocument();
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it("creates the flight, then adds each cabin once, and offers to create another", async () => {
    mockFetch.mockResolvedValueOnce(FLIGHT).mockResolvedValue({});
    renderForm();
    fillFlight();
    fillCabin("Economy", "150", "199.99", "1", "23");
    fillCabin("Business", "20", "900", "2", "32");

    submit();

    expect(await screen.findByText("Flight MS777 is created")).toBeInTheDocument();
    expect(mockFetch).toHaveBeenCalledTimes(3);
    expect(mockFetch).toHaveBeenNthCalledWith(1, "/flights", {
      method: "POST",
      json: { flightNumber: "MS777", departureAirport: "CAI", arrivalAirport: "DXB", departureTime: "2099-12-05T10:00", arrivalTime: "2099-12-05T14:00" },
    });
    expect(mockFetch).toHaveBeenNthCalledWith(2, "/flights/flight-1/cabins", {
      method: "POST",
      json: { cabinClass: "ECONOMY", totalSeats: 150, price: 199.99, freeBags: 1, maxBagWeightKg: 23 },
    });
    expect(mockFetch).toHaveBeenNthCalledWith(3, "/flights/flight-1/cabins", {
      method: "POST",
      json: { cabinClass: "BUSINESS", totalSeats: 20, price: 900, freeBags: 2, maxBagWeightKg: 32 },
    });
    expect(screen.getByRole("link", { name: "Back to my flights" })).toHaveAttribute("href", "/airline");

    fireEvent.click(screen.getByRole("button", { name: "Create another flight" }));
    expect(screen.getByLabelText(/^Flight number/)).toHaveValue("");
  });

  it("FLT-03: shows a duplicate flight number next to the number and adds no cabins", async () => {
    mockFetch.mockRejectedValueOnce(new ApiError(409, "A flight with this number already exists on this date"));
    renderForm();
    fillFlight();
    fillCabin("Economy");

    submit();

    expect(await screen.findByText("A flight with this number already exists on this date")).toBeInTheDocument();
    expect(mockFetch).toHaveBeenCalledTimes(1);
    expect(screen.getByLabelText(/^Flight number/)).toHaveAttribute("aria-invalid", "true");
  });

  it("FLT-03: shows the backend's past-departure message next to the departure time", async () => {
    mockFetch.mockRejectedValueOnce(new ApiError(400, "Departure time cannot be in the past."));
    renderForm();
    fillFlight();
    fillCabin("Economy");

    submit();

    expect(await screen.findByText("Departure time cannot be in the past.")).toBeInTheDocument();
    expect(screen.getByLabelText(/^Departure date and time/)).toHaveAttribute("aria-invalid", "true");
  });

  it("GEN-02: shows the backend's field errors on the flight", async () => {
    mockFetch.mockRejectedValueOnce(
      new ApiError(400, "Validation failed", { flightNumber: ["flight number must be 2 to 6 uppercase letters or digits"] }),
    );
    renderForm();
    fillFlight();
    fillCabin("Economy");

    submit();

    expect(await screen.findByText("flight number must be 2 to 6 uppercase letters or digits")).toBeInTheDocument();
  });

  it("shows other errors, for example a moderator with no airline, above the buttons", async () => {
    mockFetch.mockRejectedValueOnce(new ApiError(403, "You are not assigned to an airline"));
    renderForm();
    fillFlight();
    fillCabin("Economy");

    submit();

    expect(await screen.findByText("You are not assigned to an airline")).toBeInTheDocument();
  });

  it("keeps the created flight when a cabin fails and only retries the missing cabins", async () => {
    mockFetch
      .mockResolvedValueOnce(FLIGHT) // flight
      .mockResolvedValueOnce({}) // economy
      .mockRejectedValueOnce(new ApiError(400, "Validation failed", { totalSeats: ["totalSeats must not be less than 1"] })); // business
    renderForm();
    fillFlight();
    fillCabin("Economy");
    fillCabin("Business");

    submit();

    expect(await screen.findByText(/Flight MS777 was created, but the Business cabin could not be added/)).toBeInTheDocument();
    expect(within(cabinBox("Business")).getByText("totalSeats must not be less than 1")).toBeInTheDocument();
    expect(screen.getByLabelText(/^Flight number/)).toBeDisabled();
    expect(within(cabinBox("Economy")).getByText("Economy cabin added")).toBeInTheDocument();

    mockFetch.mockResolvedValueOnce({});
    fireEvent.change(within(cabinBox("Business")).getByLabelText(/^Seats/), { target: { value: "20" } });
    submit("Add the remaining cabins");

    expect(await screen.findByText("Flight MS777 is created")).toBeInTheDocument();
    expect(mockFetch).toHaveBeenCalledTimes(4);
    expect(mockFetch).toHaveBeenLastCalledWith("/flights/flight-1/cabins", {
      method: "POST",
      json: expect.objectContaining({ cabinClass: "BUSINESS", totalSeats: 20 }),
    });
    expect(mockFetch.mock.calls.filter(([path]) => path === "/flights")).toHaveLength(1);
  });

  it("FLT-04: creates the flight without cabins when none is switched on (the backend allows it)", async () => {
    mockFetch.mockResolvedValueOnce(FLIGHT);
    renderForm();
    fillFlight();

    submit();

    expect(await screen.findByText("Flight MS777 is created")).toBeInTheDocument();
    expect(mockFetch).toHaveBeenCalledTimes(1);
    expect(mockFetch).toHaveBeenCalledWith("/flights", expect.objectContaining({ method: "POST" }));
    expect(screen.getByText(/It is Scheduled with 0 cabins/)).toBeInTheDocument();
  });

  it("does not send the flight twice when the button is pressed again while saving", async () => {
    let finish: (value: unknown) => void = () => {};
    mockFetch.mockReturnValueOnce(new Promise((resolve) => (finish = resolve)) as never);
    renderForm();
    fillFlight();

    submit();
    const button = await screen.findByRole("button", { name: /Create flight/ });
    expect(button).toBeDisabled();
    fireEvent.click(button);
    fireEvent.submit(button.closest("form")!);

    expect(mockFetch).toHaveBeenCalledTimes(1);
    finish(FLIGHT);
    expect(await screen.findByText("Flight MS777 is created")).toBeInTheDocument();
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });
});

describe("FLT-12 helpers", () => {
  const cairo = { id: "a1", iataCode: "CAI", name: "", city: "", country: "", timezone: "Africa/Cairo" };
  const dubai = { id: "a2", iataCode: "DXB", name: "", city: "", country: "", timezone: "Asia/Dubai" };

  it("validateFlight accepts a good flight and rejects a bad flight number", () => {
    const good = { flightNumber: "ms777", departureAirport: "CAI", arrivalAirport: "DXB", departureTime: "2099-12-05T10:00", arrivalTime: "2099-12-05T14:00" };
    expect(validateFlight(good, { departure: cairo, arrival: dubai })).toEqual({});
    expect(validateFlight({ ...good, flightNumber: "M" }, { departure: cairo, arrival: dubai })).toHaveProperty("flightNumber");
    expect(validateFlight({ ...good, flightNumber: "MS-777" }, { departure: cairo, arrival: dubai })).toHaveProperty("flightNumber");
  });

  it("validateFlight rejects a date that does not exist", () => {
    const bad = { flightNumber: "MS777", departureAirport: "CAI", arrivalAirport: "DXB", departureTime: "2099-02-30T10:00", arrivalTime: "2099-03-01T10:00" };
    expect(validateFlight(bad, { departure: cairo, arrival: dubai }).departureTime).toEqual(["This is not a real date and time."]);
  });

  it("validateCabins ignores cabins that are off or already added", () => {
    const cabins = {
      ECONOMY: { enabled: true, totalSeats: "", price: "", freeBags: "", maxBagWeightKg: "" },
      PREMIUM_ECONOMY: { enabled: false, totalSeats: "", price: "", freeBags: "", maxBagWeightKg: "" },
      BUSINESS: { enabled: true, totalSeats: "", price: "", freeBags: "", maxBagWeightKg: "" },
      FIRST: { enabled: false, totalSeats: "", price: "", freeBags: "", maxBagWeightKg: "" },
    };
    const errors = validateCabins(cabins, new Set(["ECONOMY"] as const));
    expect(Object.keys(errors).every((key) => key.startsWith("cabins.BUSINESS."))).toBe(true);
    expect(errors[cabinKey("BUSINESS", "totalSeats")]).toBeDefined();
  });

  it("builds the request bodies the backend expects", () => {
    expect(toFlightBody({ flightNumber: " ms777 ", departureAirport: "CAI", arrivalAirport: "DXB", departureTime: "2099-12-05T10:00", arrivalTime: "2099-12-05T14:00" }).flightNumber).toBe("MS777");
    expect(toCabinBody("FIRST", { enabled: true, totalSeats: "8", price: "1500.50", freeBags: "3", maxBagWeightKg: "32" })).toEqual({
      cabinClass: "FIRST",
      totalSeats: 8,
      price: 1500.5,
      freeBags: 3,
      maxBagWeightKg: 32,
    });
  });
});
