import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { apiFetch } from "@/lib/api";
import { LinkedBookings } from "./linked-bookings";
import { airportDay, eligible, matchingDays, type BookingLinksPage } from "./booking-links-data";
import { ApiError } from "@/lib/api";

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

const cancelled = { ...flight, id: "flight-booking-2", bookingReference: "FL-2", status: "CANCELLED" };
const hotel = { id: "hotel-booking-1", status: "COMPLETED", checkIn: "2028-02-01", checkOut: "2028-02-02", hotel: { name: "Nile Palace" } };
const days2 = [...days, { id: "day-2", dayNumber: 2, cityId: "LXR", notes: "", date: "2028-02-02" }];

test("ITN-27: cancelled bookings are not offered", async () => {
  fetch.mockImplementation(async path => {
    if (path === "/flight-bookings?group=upcoming&page=1") return { items: [flight], total: 1, page: 1, pageSize: 10 } as never;
    if (path === "/flight-bookings?group=past&page=1") return { items: [cancelled], total: 1, page: 1, pageSize: 10 } as never;
    return empty as never;
  });
  render(<LinkedBookings itineraryId="itinerary-1" days={days} initial={empty} />);
  expect(await screen.findByRole("option", { name: "FL-1 · CONFIRMED" })).toBeInTheDocument();
  expect(screen.queryByRole("option", { name: /FL-2/ })).not.toBeInTheDocument();
});

test("ITN-27: linking sends the booking type, id and chosen days", async () => {
  render(<LinkedBookings itineraryId="itinerary-1" days={days2} initial={empty} />);
  await screen.findByRole("option", { name: "FL-1 · CONFIRMED" });
  fireEvent.change(screen.getByLabelText("Eligible booking"), { target: { value: "flight-booking-1" } });
  expect(screen.getByRole("checkbox", { name: "Day 1 · CAI" })).toBeChecked();
  fireEvent.click(screen.getByRole("checkbox", { name: "Day 2 · LXR" }));
  fireEvent.click(screen.getByRole("button", { name: "Link booking" }));
  await waitFor(() => expect(fetch).toHaveBeenCalledWith("/itineraries/itinerary-1/bookings", { method: "POST", json: { bookingType: "flight", bookingId: "flight-booking-1", dayIds: ["day-1", "day-2"] } }));
  await waitFor(() => expect(fetch).toHaveBeenCalledWith("/itineraries/itinerary-1/bookings"));
});

test("ITN-27: hotel reservations are offered and pre-select their stay days", async () => {
  fetch.mockImplementation(async (path, init) => {
    if (init?.method === "POST") return link as never;
    if (path === "/hotel-bookings?group=past&page=1") return { items: [hotel], total: 1, page: 1, pageSize: 10, totalPages: 1 } as never;
    if (path.startsWith("/hotel-bookings") || path.startsWith("/flight-bookings")) return { items: [], total: 0, page: 1, pageSize: 10, totalPages: 0 } as never;
    return empty as never;
  });
  render(<LinkedBookings itineraryId="itinerary-1" days={days2} initial={empty} />);
  fireEvent.change(screen.getByLabelText("Booking type"), { target: { value: "hotel" } });
  expect(await screen.findByRole("option", { name: "Nile Palace · COMPLETED" })).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText("Eligible booking"), { target: { value: "hotel-booking-1" } });
  expect(screen.getByRole("checkbox", { name: "Day 1 · CAI" })).toBeChecked();
  expect(screen.getByRole("checkbox", { name: "Day 2 · LXR" })).not.toBeChecked();
  fireEvent.click(screen.getByRole("button", { name: "Link booking" }));
  await waitFor(() => expect(fetch).toHaveBeenCalledWith("/itineraries/itinerary-1/bookings", expect.objectContaining({ json: { bookingType: "hotel", bookingId: "hotel-booking-1", dayIds: ["day-1"] } })));
});

test.each([[400, "Booking does not match these days"], [409, "Booking is already linked"]])("ITN-27: a %s from linking shows the backend message", async (status, message) => {
  fetch.mockImplementation(async (path, init) => {
    if (init?.method === "POST") throw new ApiError(status, message);
    if (path === "/flight-bookings?group=upcoming&page=1") return { items: [flight], total: 1, page: 1, pageSize: 10 } as never;
    return { items: [], total: 0, page: 1, pageSize: 10, totalPages: 0 } as never;
  });
  render(<LinkedBookings itineraryId="itinerary-1" days={days} initial={empty} />);
  await screen.findByRole("option", { name: "FL-1 · CONFIRMED" });
  fireEvent.change(screen.getByLabelText("Eligible booking"), { target: { value: "flight-booking-1" } });
  fireEvent.click(screen.getByRole("button", { name: "Link booking" }));
  expect(await screen.findByText(message)).toBeInTheDocument();
});

test("ITN-27: a failed unlink shows the error in the dialog", async () => {
  fetch.mockImplementation(async (path, init) => {
    if (init?.method === "DELETE") throw new ApiError(404, "Booking link not found");
    return { items: [], total: 0, page: 1, pageSize: 10, totalPages: 0 } as never;
  });
  render(<LinkedBookings itineraryId="itinerary-1" days={days} initial={{ ...empty, items: [link], total: 1, totalPages: 1 }} />);
  fireEvent.click(screen.getByRole("button", { name: "Unlink" }));
  const dialog = await screen.findByRole("alertdialog");
  fireEvent.click(within(dialog).getByRole("button", { name: "Unlink booking" }));
  expect(await within(dialog).findByText("Booking link not found")).toBeInTheDocument();
});

test("GEN-05: more than 10 links can be paged through", async () => {
  const second = { ...link, id: "link-11", bookingReference: "FL-11" };
  fetch.mockImplementation(async path => {
    if (path === "/itineraries/itinerary-1/bookings?page=2") return { items: [second], total: 11, page: 2, pageSize: 10, totalPages: 2 } as never;
    if (path.startsWith("/flight-bookings") || path.startsWith("/hotel-bookings")) return { items: [], total: 0, page: 1, pageSize: 10, totalPages: 0 } as never;
    return empty as never;
  });
  render(<LinkedBookings itineraryId="itinerary-1" days={days} initial={{ items: [link], total: 11, page: 1, pageSize: 10, totalPages: 2 }} />);
  expect(screen.getByText("Page 1 of 2 · 11 linked bookings")).toBeInTheDocument();
  fireEvent.click(within(screen.getByRole("navigation", { name: "Linked booking pages" })).getByRole("button", { name: /2/ }));
  expect(await screen.findByText("FL-11")).toBeInTheDocument();
  expect(screen.getByText("Page 2 of 2 · 11 linked bookings")).toBeInTheDocument();
});

test("GEN-05: unlinking the only link on the last page moves back a page", async () => {
  const second = { ...link, id: "link-11", bookingReference: "FL-11" };
  let removed = false;
  fetch.mockImplementation(async (path, init) => {
    if (init?.method === "DELETE") { removed = true; return {} as never; }
    if (path === "/itineraries/itinerary-1/bookings?page=2") return (removed ? { items: [], total: 10, page: 2, pageSize: 10, totalPages: 1 } : { items: [second], total: 11, page: 2, pageSize: 10, totalPages: 2 }) as never;
    if (path === "/itineraries/itinerary-1/bookings") return { items: [link], total: 10, page: 1, pageSize: 10, totalPages: 1 } as never;
    return { items: [], total: 0, page: 1, pageSize: 10, totalPages: 0 } as never;
  });
  render(<LinkedBookings itineraryId="itinerary-1" days={days} initial={{ items: [second], total: 11, page: 2, pageSize: 10, totalPages: 2 }} />);
  fireEvent.click(screen.getByRole("button", { name: "Unlink" }));
  fireEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Unlink booking" }));
  expect(await screen.findByText("FL-1")).toBeInTheDocument();
  expect(screen.queryByRole("navigation", { name: "Linked booking pages" })).not.toBeInTheDocument();
});

test("GEN-06: a flight's default day is its arrival date in the arrival airport's time zone", () => {
  // 22:30 UTC on 1 Feb is 00:30 on 2 Feb in Cairo (UTC+2).
  const late = { ...flight, outbound: { ...flight.outbound, arrivalUtc: "2028-02-01T22:30:00Z", to: { iataCode: "LXR", city: "luxor", timezone: "Africa/Cairo" } } };
  expect(airportDay("2028-02-01T22:30:00Z", "Africa/Cairo")).toBe("2028-02-02");
  expect(matchingDays("flight", late as never, days2)).toEqual(["day-2"]);
  expect(airportDay("2028-02-01T22:30:00Z", undefined)).toBe("2028-02-01");
});
