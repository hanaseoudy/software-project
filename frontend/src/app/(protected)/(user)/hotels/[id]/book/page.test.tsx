import { render, screen } from "@testing-library/react";

import { ApiError } from "@/lib/api";

import BookHotelPage from "./page";

const serverFetch = jest.fn();
jest.mock("@/lib/api/server", () => ({ serverFetch: (...args: unknown[]) => serverFetch(...args) }));
jest.mock("next/navigation", () => ({ useRouter: () => ({ push: jest.fn(), refresh: jest.fn() }) }));
jest.mock("@/components/auth", () => ({ SessionRecovery: () => <p>Session recovery</p> }));

const ROOM = {
  id: "room-a",
  roomNumber: "101",
  type: "Double",
  beds: 2,
  maxOccupancy: 2,
  pricePerNight: 100,
  currency: "USD",
  nights: 3,
  totalStayPrice: 300,
};

async function renderPage(query: Record<string, string>) {
  render(await BookHotelPage({ params: Promise.resolve({ id: "hotel-1" }), searchParams: Promise.resolve(query) }));
}

beforeEach(() => serverFetch.mockReset());

describe("/hotels/[id]/book page (HTL-3)", () => {
  it("loads the free rooms for the dates in the URL and pre-selects ?rooms=", async () => {
    serverFetch.mockResolvedValue({ id: "hotel-1", name: "Nile Palace", cityName: "Cairo", countryName: "Egypt", availableRooms: [ROOM] });
    await renderPage({ checkIn: "2030-12-20", checkOut: "2030-12-23", rooms: "room-a" });
    expect(serverFetch).toHaveBeenCalledWith("/hotels/hotel-1?checkIn=2030-12-20&checkOut=2030-12-23");
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Book Nile Palace");
    expect(screen.getByText(/2030-12-23/).closest("p")).toHaveTextContent("2030-12-20 to 2030-12-23 · 3 nights");
    expect(screen.getByRole("checkbox", { name: /Room 101/ })).toBeChecked();
    expect(screen.getByRole("link", { name: "Change dates" })).toHaveAttribute("href", "/hotels/hotel-1/book?rooms=room-a");
  });

  it("asks for dates when the URL has none, without asking the backend for rooms", async () => {
    serverFetch.mockResolvedValue({ id: "hotel-1", name: "Nile Palace" });
    await renderPage({});
    expect(serverFetch).toHaveBeenCalledWith("/hotels/hotel-1");
    expect(screen.getByText("When are you staying?")).toBeInTheDocument();
  });

  it("shows the date error when check-out is not after check-in", async () => {
    serverFetch.mockResolvedValue({ id: "hotel-1", name: "Nile Palace" });
    await renderPage({ checkIn: "2030-12-20", checkOut: "2030-12-20" });
    expect(screen.getByText("Check-out must be after check-in.")).toBeInTheDocument();
  });

  it("shows an empty state when no room is free", async () => {
    serverFetch.mockResolvedValue({ id: "hotel-1", name: "Nile Palace", availableRooms: [] });
    await renderPage({ checkIn: "2030-12-20", checkOut: "2030-12-23" });
    expect(screen.getByText("No rooms are free for these dates")).toBeInTheDocument();
  });

  it("shows 'Hotel not found' for a 404", async () => {
    serverFetch.mockRejectedValue(new ApiError(404, "Hotel not found"));
    await renderPage({ checkIn: "2030-12-20", checkOut: "2030-12-23" });
    expect(screen.getByText("Hotel not found")).toBeInTheDocument();
  });

  it("shows the backend's date error (400) on the dates form", async () => {
    serverFetch.mockRejectedValue(new ApiError(400, "Validation failed", { checkOut: ["Check-out must be after check-in"] }));
    await renderPage({ checkIn: "2030-12-20", checkOut: "2030-12-23" });
    expect(screen.getByText("Check-out must be after check-in")).toBeInTheDocument();
  });

  it("recovers the session on 401 instead of throwing", async () => {
    serverFetch.mockRejectedValue(new ApiError(401, "Unauthorized"));
    await renderPage({ checkIn: "2030-12-20", checkOut: "2030-12-23" });
    expect(screen.getByText("Session recovery")).toBeInTheDocument();
  });
});
