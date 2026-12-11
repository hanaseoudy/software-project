import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { apiFetch } from "@/lib/api";
import { LinkedBookings } from "./linked-bookings";
import { eligible, matchingDays, type BookingLinksPage } from "./booking-links-data";

jest.mock("@/lib/api", () => ({ ...jest.requireActual("@/lib/api"), apiFetch: jest.fn() }));

const fetch = jest.mocked(apiFetch);
const days = [{ id: "day-1", dayNumber: 1, cityId: "CAI", notes: "", date: "2028-02-01" }];
const empty: BookingLinksPage = { items: [], total: 0, page: 1, pageSize: 10, totalPages: 0 };
const flight = { id: "flight-booking-1", bookingReference: "FL-1", status: "CONFIRMED", tripType: "ONE_WAY", cabinClass: "ECONOMY", passengers: ["Adult"], outbound: { flightNumber: "EG101", airline: null, from: null, to: null, departureUtc: "2028-02-01T07:00:00Z", arrivalUtc: "2028-02-01T09:00:00Z" } };
const link = { id: "link-1", itineraryId: "itinerary-1", bookingType: "flight" as const, bookingId: "flight-booking-1", bookingReference: "FL-1", bookingStatus: "CONFIRMED", state: "ACTIVE" as const, reason: null, currency: "USD", bookingAmount: 100, dayIds: ["day-1"], allocations: [] };

beforeEach(() => {
  jest.clearAllMocks();
  fetch.mockImplementation(async (path, init) => {
    if (init?.method === "POST") return link as never;
    if (init?.method === "DELETE") return { message: "Booking link removed successfully" } as never;
    if (path === "/flight-bookings?group=upcoming&page=1") return { items: [flight], total: 1, page: 1, pageSize: 10 } as never;
    if (path === "/flight-bookings?group=past&page=1") return { items: [], total: 0, page: 1, pageSize: 10 } as never;
    if (path === "/hotel-bookings?group=upcoming&page=1" || path === "/hotel-bookings?group=past&page=1") return { items: [], total: 0, page: 1, pageSize: 10, totalPages: 0 } as never;
    return empty as never;
  });
});

test("ITN-27: renders an empty state and only exposes confirmed/completed booking choices", async () => {
  render(<LinkedBookings itineraryId="itinerary-1" days={days} initial={empty} />);
  expect(screen.getByRole("heading", { name: "No linked bookings" })).toBeInTheDocument();
  expect(await screen.findByRole("option", { name: "FL-1 · CONFIRMED" })).toBeInTheDocument();
});

test("ITN-27: eligibility and day allocation use the verified status/date rules", () => {
  expect(eligible("CONFIRMED")).toBe(true);
  expect(eligible("COMPLETED")).toBe(true);
  expect(eligible("CANCELLED")).toBe(false);
  expect(matchingDays("hotel", { id: "h1", checkIn: "2028-02-01", checkOut: "2028-02-02" } as never, days)).toEqual(["day-1"]);
});

test("ITN-27: confirms unlinking and deletes only the association ID", async () => {
  render(<LinkedBookings itineraryId="itinerary-1" days={days} initial={{ ...empty, items: [link], total: 1, totalPages: 1 }} />);
  fireEvent.click(screen.getByRole("button", { name: "Unlink" }));
  const dialog = await screen.findByRole("alertdialog");
  expect(within(dialog).getByText(/does not cancel or delete the booking/)).toBeInTheDocument();
  fireEvent.click(within(dialog).getByRole("button", { name: "Unlink booking" }));
  await waitFor(() => expect(fetch).toHaveBeenCalledWith("/itineraries/itinerary-1/bookings/link-1", { method: "DELETE" }));
  expect(fetch).not.toHaveBeenCalledWith(expect.stringContaining("flight-bookings/flight-booking-1"), expect.anything());
});
