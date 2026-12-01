import { fireEvent, render, screen, within } from "@testing-library/react";

import { ApiError, apiFetch } from "@/lib/api";

import { BookingForm } from "./booking-form";
import type { AvailableRoom } from "./booking-rules";

jest.mock("@/lib/api", () => {
  const actual = jest.requireActual("@/lib/api");
  return { ...actual, apiFetch: jest.fn() };
});
const push = jest.fn();
const refresh = jest.fn();
jest.mock("next/navigation", () => ({ useRouter: () => ({ push, refresh }) }));

const mockFetch = apiFetch as jest.MockedFunction<typeof apiFetch>;

const room = (id: string, roomNumber: string, pricePerNight: number, maxOccupancy: number): AvailableRoom => ({
  id,
  roomNumber,
  type: "Double",
  beds: 2,
  maxOccupancy,
  pricePerNight,
  currency: "USD",
  nights: 3,
  totalStayPrice: pricePerNight * 3,
});
const ROOMS = [room("a", "101", 100, 2), room("b", "102", 120.5, 3)];

beforeEach(() => {
  mockFetch.mockReset();
  push.mockReset();
  refresh.mockReset();
});

function renderForm(initial = {}) {
  render(
    <BookingForm
      hotelId="hotel-1"
      checkIn="2030-12-20"
      checkOut="2030-12-23"
      nights={3}
      rooms={ROOMS}
      initial={initial}
      backHref="/hotels/hotel-1?checkIn=2030-12-20&checkOut=2030-12-23"
    />,
  );
}

const checkbox = (roomNumber: string) => screen.getByRole("checkbox", { name: new RegExp(`Room ${roomNumber}`) });
const submit = () => fireEvent.click(screen.getByRole("button", { name: "Continue to checkout" }));

describe("BookingForm (HTL-16, HTL-18)", () => {
  it("shows the pre-selected room with one adult and its price", () => {
    renderForm({ a: { adults: 1, children: 0 } });
    expect(checkbox("101")).toBeChecked();
    expect(screen.getByLabelText("Adults in room 101")).toHaveValue("1");
    expect(screen.getByTestId("booking-total")).toHaveTextContent("USD 300.00");
  });

  it("updates the total as rooms are chosen: sum of nights x price", () => {
    renderForm();
    expect(screen.getByText("No rooms chosen yet.")).toBeInTheDocument();
    fireEvent.click(checkbox("101"));
    fireEvent.click(checkbox("102"));
    const lines = screen.getByRole("list", { name: "Price per room" });
    expect(within(lines).getByText(/Room 102: 3 nights × USD 120.50/)).toBeInTheDocument();
    expect(screen.getByTestId("booking-total")).toHaveTextContent("USD 661.50");
  });

  it("refuses to continue without a room", () => {
    renderForm();
    submit();
    expect(screen.getByText("Choose at least one room.")).toBeInTheDocument();
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it("refuses a reservation with no adult", () => {
    renderForm({ a: { adults: 1, children: 0 } });
    fireEvent.change(screen.getByLabelText("Adults in room 101"), { target: { value: "0" } });
    fireEvent.change(screen.getByLabelText("Children (ages 0–17) in room 101"), { target: { value: "1" } });
    submit();
    expect(screen.getByText("Add at least one adult to the reservation.")).toBeInTheDocument();
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it("refuses a room over its maximum occupancy and marks its fields", () => {
    renderForm({ a: { adults: 1, children: 0 } });
    fireEvent.change(screen.getByLabelText("Adults in room 101"), { target: { value: "2" } });
    fireEvent.change(screen.getByLabelText("Children (ages 0–17) in room 101"), { target: { value: "1" } });
    submit();
    expect(screen.getByText("Room 101 allows at most 2 guests.")).toBeInTheDocument();
    expect(screen.getByLabelText("Adults in room 101")).toHaveAttribute("aria-invalid", "true");
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it("holds all chosen rooms with one request and goes to the checkout summary", async () => {
    mockFetch.mockResolvedValueOnce({ _id: "res-7", status: "PENDING_PAYMENT", totalPrice: 661.5 });
    renderForm({ a: { adults: 1, children: 0 } });
    fireEvent.click(checkbox("102"));
    fireEvent.change(screen.getByLabelText("Adults in room 102"), { target: { value: "0" } });
    fireEvent.change(screen.getByLabelText("Children (ages 0–17) in room 102"), { target: { value: "2" } });
    submit();
    await screen.findByRole("button", { name: "Continue to checkout" });
    expect(mockFetch).toHaveBeenCalledWith("/hotel-bookings", {
      method: "POST",
      json: {
        hotelId: "hotel-1",
        checkIn: "2030-12-20",
        checkOut: "2030-12-23",
        rooms: [
          { roomId: "a", adults: 1, children: 0 },
          { roomId: "b", adults: 0, children: 2 },
        ],
      },
    });
    expect(push).toHaveBeenCalledWith("/checkout/hotel/res-7/summary");
  });

  it("explains that nothing was held when a room was taken (409) and offers to reload the rooms", async () => {
    mockFetch.mockRejectedValueOnce(new ApiError(409, "One or more rooms are already reserved for the selected dates"));
    renderForm({ a: { adults: 1, children: 0 } });
    submit();
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "One or more rooms are already reserved for the selected dates. Nothing was held.",
    );
    fireEvent.click(screen.getByRole("button", { name: "Show the rooms that are free now" }));
    expect(refresh).toHaveBeenCalled();
    expect(push).not.toHaveBeenCalled();
  });

  it("shows the backend message for other refusals, such as an unverified email (403)", async () => {
    mockFetch.mockRejectedValueOnce(new ApiError(403, "Please verify your email before booking"));
    renderForm({ a: { adults: 1, children: 0 } });
    submit();
    expect(await screen.findByRole("alert")).toHaveTextContent("Please verify your email before booking");
    expect(screen.queryByRole("button", { name: "Show the rooms that are free now" })).not.toBeInTheDocument();
  });

  it("does not open /checkout/hotel/undefined when the response has no reservation id", async () => {
    mockFetch.mockResolvedValueOnce({ status: "PENDING_PAYMENT" });
    renderForm({ a: { adults: 1, children: 0 } });
    submit();
    expect(await screen.findByRole("alert")).toHaveTextContent("we couldn't open the checkout");
    expect(push).not.toHaveBeenCalled();
  });
});
