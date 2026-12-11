import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";

import { ToastProvider } from "@/components/feedback";
import { ApiError, apiFetch } from "@/lib/api";

import { bagSummary, csvFileName, FlightBookings, type FlightBookingsData } from "./flight-bookings";

jest.mock("@/lib/api", () => {
  const actual = jest.requireActual("@/lib/api");
  return { ...actual, apiFetch: jest.fn() };
});

const mockFetch = apiFetch as jest.MockedFunction<typeof apiFetch>;

const DATA: FlightBookingsData = {
  flightId: "flight-1",
  flightNumber: "MS777",
  cabinsRemaining: [
    { cabinClass: "ECONOMY", seatsRemaining: 70 },
    { cabinClass: "BUSINESS", seatsRemaining: 1 },
  ],
  bookings: [
    {
      bookingReference: "BK-AAA111",
      cabinClass: "ECONOMY",
      status: "CONFIRMED",
      tripType: "ONE_WAY",
      passengers: [
        {
          firstName: "Mariam",
          lastName: "Mashoud",
          type: "ADULT",
          seatNumber: "12A",
          baggage: [
            { weightKg: 23, isExtra: false },
            { weightKg: 20, isExtra: true },
          ],
        },
        { firstName: "Sara", lastName: "Goma", type: "CHILD", seatNumber: null, baggage: [] },
      ],
      payment: { fares: 180, baggageFees: 40, total: 220, currency: "USD" },
      refund: null,
    },
    {
      bookingReference: "BK-BBB222",
      cabinClass: "BUSINESS",
      status: "CANCELLED",
      tripType: "ROUND_TRIP",
      passengers: [
        { firstName: "Omar", lastName: "Ali", type: "ADULT", seatNumber: "2C", baggage: [{ weightKg: 30, isExtra: false }] },
      ],
      payment: { fares: 900, baggageFees: 0, total: 900, currency: "USD" },
      refund: { status: "refunded", amount: 900, currency: "USD", processedAt: "2026-12-09T11:45:04.000Z" },
    },
  ],
};

function renderPage() {
  return render(
    <ToastProvider>
      <FlightBookings flightId="flight-1" />
    </ToastProvider>,
  );
}

const createObjectURL = jest.fn(() => "blob:csv");
const revokeObjectURL = jest.fn();

beforeEach(() => {
  mockFetch.mockReset();
  createObjectURL.mockClear();
  revokeObjectURL.mockClear();
  Object.assign(URL, { createObjectURL, revokeObjectURL });
});

describe("FLT-14: flight bookings page (FLT-29)", () => {
  it("loads the bookings of the flight and shows the seats left per cabin", async () => {
    mockFetch.mockResolvedValueOnce(DATA as never);
    renderPage();

    expect(await screen.findByRole("heading", { name: "Bookings of flight MS777" })).toBeInTheDocument();
    expect(mockFetch).toHaveBeenCalledWith("/flights/flight-1/bookings");
    expect(screen.getByText("Economy: 70 seats left")).toBeInTheDocument();
    expect(screen.getByText("Business: 1 seat left")).toBeInTheDocument();
  });

  it("shows each booking with its reference, passengers, cabin, seats and status badge", async () => {
    mockFetch.mockResolvedValueOnce(DATA as never);
    renderPage();
    await screen.findByText("BK-AAA111");

    const rows = screen.getAllByRole("row");
    expect(rows).toHaveLength(3); // header + two bookings
    const first = within(rows[1]);
    expect(first.getByText("BK-AAA111")).toBeInTheDocument();
    expect(first.getByText("Mariam Mashoud")).toBeInTheDocument();
    expect(first.getByText("Sara Goma")).toBeInTheDocument();
    expect(first.getByText("12A")).toBeInTheDocument();
    expect(first.getByText("Not assigned")).toBeInTheDocument();
    expect(first.getByText("Economy")).toBeInTheDocument();
    expect(first.getByText("Confirmed")).toBeInTheDocument();
    expect(within(rows[2]).getByText("Cancelled")).toBeInTheDocument();
    expect(screen.getByText("2 bookings, 3 passengers")).toBeInTheDocument();
  });

  it("shows each passenger's type and bags, what each booking paid, and its refund status", async () => {
    mockFetch.mockResolvedValueOnce(DATA as never);
    renderPage();
    await screen.findByText("BK-AAA111");

    const [, first, second] = screen.getAllByRole("row").map((row) => within(row));
    expect(first.getByText("(Adult)")).toBeInTheDocument();
    expect(first.getByText("(Child)")).toBeInTheDocument();
    expect(first.getByText("1 free bag (23 kg), 1 extra bag (20 kg)")).toBeInTheDocument();
    expect(first.getByText("No bags")).toBeInTheDocument();
    expect(first.getByText("USD 220.00")).toBeInTheDocument();
    expect(first.getByText("Fares USD 180.00 + bags USD 40.00")).toBeInTheDocument();
    expect(first.queryByText(/Refund/)).not.toBeInTheDocument(); // no refund for a confirmed booking

    expect(second.getByText("Round trip")).toBeInTheDocument();
    expect(second.getByText("1 free bag (30 kg)")).toBeInTheDocument();
    expect(second.getByText(/Refunded/).closest("[data-status]")).toHaveAttribute("data-status", "refunded");
  });

  it.each([
    ["pending", "Refund pending"],
    ["failed", "Refund failed"],
  ] as const)("shows a %s refund", async (status, label) => {
    const booking = { ...DATA.bookings[1], refund: { status, amount: 900, currency: "USD", processedAt: null } };
    mockFetch.mockResolvedValueOnce({ ...DATA, bookings: [booking] } as never);
    renderPage();

    expect((await screen.findByText(new RegExp(label))).closest("[data-status]")).toHaveAttribute("data-status", status);
  });

  it("still works with an older backend that sends no payment, bags or refund", async () => {
    mockFetch.mockResolvedValueOnce({
      ...DATA,
      bookings: [
        {
          bookingReference: "BK-OLD",
          cabinClass: "ECONOMY",
          status: "CONFIRMED",
          passengers: [{ firstName: "Old", lastName: "Shape", seatNumber: null }],
        },
      ],
    } as never);
    renderPage();

    expect(await screen.findByText("BK-OLD")).toBeInTheDocument();
    expect(screen.getAllByText("—")).toHaveLength(2); // bags and paid
  });

  it("summarises bags", () => {
    expect(bagSummary()).toBe("No bags");
    expect(bagSummary([{ weightKg: 10, isExtra: false }, { weightKg: 12.5, isExtra: false }])).toBe("2 free bags (22.5 kg)");
    expect(bagSummary([{ weightKg: 20, isExtra: true }])).toBe("1 extra bag (20 kg)");
  });

  it("shows an empty state when the flight has no bookings", async () => {
    mockFetch.mockResolvedValueOnce({ ...DATA, bookings: [] } as never);
    renderPage();

    expect(await screen.findByText("No bookings yet")).toBeInTheDocument();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
  });

  it("shows the backend's 403 for another airline's flight, with a way back", async () => {
    mockFetch.mockRejectedValueOnce(new ApiError(403, "Moderator is not assigned to this flight airline"));
    renderPage();

    expect(await screen.findByText(/not assigned to this flight airline/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Go back|Back/ })).toBeInTheDocument();
  });

  it("shows a 404 for an unknown flight and retries when asked", async () => {
    mockFetch.mockRejectedValueOnce(new ApiError(404, "Flight not found"));
    renderPage();
    expect(await screen.findByText(/Flight not found/)).toBeInTheDocument();

    mockFetch.mockResolvedValueOnce(DATA as never);
    fireEvent.click(screen.getByRole("button", { name: /Try again/ }));
    expect(await screen.findByText("BK-AAA111")).toBeInTheDocument();
  });

  it("Export CSV downloads the file the backend sends, named after the flight", async () => {
    mockFetch.mockResolvedValueOnce(DATA as never);
    renderPage();
    await screen.findByText("BK-AAA111");
    const csv = '"Booking Reference","Passenger Name"\r\n"BK-AAA111","Mariam Mashoud"';
    mockFetch.mockResolvedValueOnce(csv as never);
    const click = jest.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});

    fireEvent.click(screen.getByRole("button", { name: "Export CSV" }));

    await waitFor(() => expect(click).toHaveBeenCalledTimes(1));
    expect(mockFetch).toHaveBeenLastCalledWith("/flights/flight-1/passengers/export");
    const blob = (createObjectURL.mock.calls[0] as unknown as [Blob])[0];
    const text = await new Promise<string>((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.readAsText(blob);
    });
    expect(text).toBe(csv);
    expect(blob.type).toBe("text/csv;charset=utf-8");
    expect(revokeObjectURL).toHaveBeenCalledWith("blob:csv");
    expect(csvFileName("flight-1")).toBe("flight-flight-1-passengers.csv");
    click.mockRestore();
  });

  it("shows the error and downloads nothing when the export fails", async () => {
    mockFetch.mockResolvedValueOnce(DATA as never);
    renderPage();
    await screen.findByText("BK-AAA111");
    mockFetch.mockRejectedValueOnce(new ApiError(500, "The export failed"));

    fireEvent.click(screen.getByRole("button", { name: "Export CSV" }));

    expect(await screen.findByText(/The export failed/)).toBeInTheDocument();
    expect(createObjectURL).not.toHaveBeenCalled();
  });

  it("links to the edit page of the flight", async () => {
    mockFetch.mockResolvedValueOnce(DATA as never);
    renderPage();

    expect(await screen.findByRole("link", { name: "Edit this flight" })).toHaveAttribute(
      "href",
      "/airline/flights/flight-1",
    );
  });
});
