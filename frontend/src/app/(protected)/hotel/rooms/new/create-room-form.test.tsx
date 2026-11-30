import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";

import { useCurrentUser } from "@/components/auth";
import { ToastProvider } from "@/components/feedback";
import { ApiError, apiFetch } from "@/lib/api";

import { CreateRoomForm, toCreateRoomBody, validateRange, validateRoom, type RoomValues } from "./create-room-form";

jest.mock("@/lib/api", () => {
  const actual = jest.requireActual("@/lib/api");
  return { ...actual, apiFetch: jest.fn() };
});
jest.mock("@/components/auth", () => ({ useCurrentUser: jest.fn() }));

const mockFetch = apiFetch as jest.MockedFunction<typeof apiFetch>;
const mockUser = useCurrentUser as jest.MockedFunction<typeof useCurrentUser>;

const MODERATOR = {
  status: "authenticated" as const,
  user: { id: "u-1", role: "moderator", providerType: "hotel", providerId: "hotel-1" },
  reload: jest.fn(),
  logout: jest.fn(),
  expire: jest.fn(),
};

const ROOM = {
  id: "room-9",
  hotelId: "hotel-1",
  roomNumber: "A101",
  type: "Double",
  beds: 2,
  maxOccupancy: 3,
  pricePerNight: 120.5,
  currency: "USD",
  isActive: true,
};

const VALID: RoomValues = { roomNumber: "A101", type: "Double", beds: "2", maxOccupancy: "3", pricePerNight: "120.50" };

beforeEach(() => {
  mockFetch.mockReset();
  mockUser.mockReturnValue(MODERATOR as unknown as ReturnType<typeof useCurrentUser>);
});

function renderForm() {
  return render(
    <ToastProvider>
      <CreateRoomForm />
    </ToastProvider>,
  );
}

function fillRoom(values: Partial<RoomValues> = {}) {
  const v = { ...VALID, ...values };
  fireEvent.change(screen.getByLabelText(/^Room number or name/), { target: { value: v.roomNumber } });
  fireEvent.change(screen.getByLabelText(/^Room type/), { target: { value: v.type } });
  fireEvent.change(screen.getByLabelText(/^Beds/), { target: { value: v.beds } });
  fireEvent.change(screen.getByLabelText(/^Maximum guests/), { target: { value: v.maxOccupancy } });
  fireEvent.change(screen.getByLabelText(/^Price per night/), { target: { value: v.pricePerNight } });
}

async function createRoom() {
  mockFetch.mockResolvedValueOnce(ROOM);
  fillRoom();
  fireEvent.click(screen.getByRole("button", { name: "Create room" }));
  await screen.findByText("Room A101 was created");
}

function addRange(start: string, end: string) {
  fireEvent.change(screen.getByLabelText(/^First day/), { target: { value: start } });
  fireEvent.change(screen.getByLabelText(/^Last day/), { target: { value: end } });
  fireEvent.click(screen.getByRole("button", { name: "Add these dates" }));
}

describe("validateRoom (HTL-03)", () => {
  it("requires every field", () => {
    expect(Object.keys(validateRoom({ roomNumber: " ", type: "", beds: "", maxOccupancy: "", pricePerNight: "" })).sort()).toEqual(
      ["beds", "maxOccupancy", "pricePerNight", "roomNumber", "type"],
    );
  });

  it("needs at least 1 bed and 1 guest, as whole numbers", () => {
    expect(validateRoom({ ...VALID, beds: "0" }).beds).toEqual(["Beds must be at least 1."]);
    expect(validateRoom({ ...VALID, maxOccupancy: "0" }).maxOccupancy).toEqual(["Maximum guests must be at least 1."]);
    expect(validateRoom({ ...VALID, beds: "1.5" }).beds).toEqual(["Beds must be a whole number."]);
    expect(validateRoom({ ...VALID, beds: "1", maxOccupancy: "1" })).toEqual({});
    expect(validateRoom({ ...VALID, beds: "51" }).beds).toEqual(["Beds can be at most 50."]);
    expect(validateRoom({ ...VALID, maxOccupancy: "101" }).maxOccupancy).toEqual(["Maximum guests can be at most 100."]);
  });

  it("needs a price above 0 with at most 2 decimals", () => {
    expect(validateRoom({ ...VALID, pricePerNight: "0" }).pricePerNight).toEqual(["The price per night must be more than 0."]);
    expect(validateRoom({ ...VALID, pricePerNight: "0.01" }).pricePerNight).toBeUndefined();
    expect(validateRoom({ ...VALID, pricePerNight: "10.555" }).pricePerNight).toEqual([
      "Enter a price such as 120 or 120.50 (at most 2 decimals).",
    ]);
  });

  it("limits the room number and type to 50 characters", () => {
    expect(validateRoom({ ...VALID, roomNumber: "x".repeat(50) }).roomNumber).toBeUndefined();
    expect(validateRoom({ ...VALID, roomNumber: "x".repeat(51), type: "y".repeat(51) })).toEqual({
      roomNumber: ["Use at most 50 characters."],
      type: ["Use at most 50 characters."],
    });
  });

  it("builds the POST body with numbers", () => {
    expect(toCreateRoomBody({ ...VALID, roomNumber: " A101 " })).toEqual({
      roomNumber: "A101",
      type: "Double",
      beds: 2,
      maxOccupancy: 3,
      pricePerNight: 120.5,
    });
  });
});

describe("validateRange (HTL-04)", () => {
  const existing = [{ id: "r1", startDate: "2026-12-10", endDate: "2026-12-20" }];

  it("requires both days and an end on or after the start", () => {
    expect(validateRange("", "", [])).toEqual({
      startDate: ["Choose the first bookable day."],
      endDate: ["Choose the last bookable day."],
    });
    expect(validateRange("2026-12-05", "2026-12-04", [])).toEqual({
      endDate: ["The last day must be on or after the first day."],
    });
    expect(validateRange("2026-12-05", "2026-12-05", [])).toEqual({});
  });

  it("rejects overlaps, counting both days, and accepts touching-free ranges", () => {
    expect(validateRange("2026-12-20", "2026-12-25", existing).startDate).toEqual([
      "These dates overlap the range 2026-12-10 to 2026-12-20.",
    ]);
    expect(validateRange("2026-12-01", "2026-12-10", existing).startDate).toBeDefined();
    expect(validateRange("2026-12-21", "2026-12-25", existing)).toEqual({});
    expect(validateRange("2026-12-01", "2026-12-09", existing)).toEqual({});
  });
});

describe("CreateRoomForm", () => {
  it("shows a loading state while the session loads", () => {
    mockUser.mockReturnValue({ ...MODERATOR, status: "loading", user: null } as unknown as ReturnType<typeof useCurrentUser>);
    renderForm();
    expect(screen.getByText("Loading your hotel")).toBeInTheDocument();
  });

  it("explains when the moderator has no hotel and sends nothing", () => {
    mockUser.mockReturnValue({
      ...MODERATOR,
      user: { ...MODERATOR.user, providerId: null },
    } as unknown as ReturnType<typeof useCurrentUser>);
    renderForm();
    expect(screen.getByText("No hotel is linked to your account")).toBeInTheDocument();
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it("shows client errors and sends nothing for an invalid room", () => {
    renderForm();
    fillRoom({ beds: "0", pricePerNight: "0" });
    fireEvent.click(screen.getByRole("button", { name: "Create room" }));
    expect(screen.getByText("Beds must be at least 1.")).toBeInTheDocument();
    expect(screen.getByText("The price per night must be more than 0.")).toBeInTheDocument();
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it("creates the room in the moderator's own hotel with the exact body", async () => {
    renderForm();
    await createRoom();
    expect(mockFetch).toHaveBeenCalledWith("/hotels/hotel-1/rooms", {
      method: "POST",
      json: { roomNumber: "A101", type: "Double", beds: 2, maxOccupancy: 3, pricePerNight: 120.5 },
    });
    expect(screen.getByText(/USD 120\.50 per night/)).toBeInTheDocument();
    expect(screen.getByText(/No dates yet/)).toBeInTheDocument();
  });

  it("shows a duplicate room number (409) under the room number", async () => {
    mockFetch.mockRejectedValueOnce(new ApiError(409, "Room A101 already exists in this hotel"));
    renderForm();
    fillRoom();
    fireEvent.click(screen.getByRole("button", { name: "Create room" }));
    expect(await screen.findByText("Room A101 already exists in this hotel")).toBeInTheDocument();
    expect(screen.getByLabelText(/^Room number or name/)).toHaveAttribute("aria-invalid", "true");
  });

  it("shows backend field errors next to their fields (GEN-02)", async () => {
    mockFetch.mockRejectedValueOnce(
      new ApiError(400, "Validation failed", { pricePerNight: ["Price per night must be more than 0"] }),
    );
    renderForm();
    fillRoom();
    fireEvent.click(screen.getByRole("button", { name: "Create room" }));
    expect(await screen.findByText("Price per night must be more than 0")).toBeInTheDocument();
  });

  it("shows other failures, such as 403, as a form error", async () => {
    mockFetch.mockRejectedValueOnce(new ApiError(403, "You can only manage rooms of your own hotel"));
    renderForm();
    fillRoom();
    fireEvent.click(screen.getByRole("button", { name: "Create room" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("You can only manage rooms of your own hotel");
  });

  it("adds bookable ranges with the second call and lists them", async () => {
    renderForm();
    await createRoom();
    mockFetch.mockResolvedValueOnce({ id: "range-1", roomId: "room-9", startDate: "2026-12-10", endDate: "2026-12-20" });
    addRange("2026-12-10", "2026-12-20");
    const list = await screen.findByRole("list");
    expect(within(list).getByText("2026-12-10 to 2026-12-20")).toBeInTheDocument();
    expect(mockFetch).toHaveBeenLastCalledWith("/hotels/hotel-1/rooms/room-9/availability", {
      method: "POST",
      json: { startDate: "2026-12-10", endDate: "2026-12-20" },
    });
    expect(screen.getByRole("link", { name: "Done: view this room" })).toHaveAttribute("href", "/hotel/rooms/room-9");
  });

  it("blocks a range that overlaps one already added, without calling the API", async () => {
    renderForm();
    await createRoom();
    mockFetch.mockResolvedValueOnce({ id: "range-1", startDate: "2026-12-10", endDate: "2026-12-20" });
    addRange("2026-12-10", "2026-12-20");
    await screen.findByText("2026-12-10 to 2026-12-20");
    const calls = mockFetch.mock.calls.length;
    addRange("2026-12-15", "2026-12-25");
    expect(screen.getByText("These dates overlap the range 2026-12-10 to 2026-12-20.")).toBeInTheDocument();
    expect(mockFetch).toHaveBeenCalledTimes(calls);
  });

  it("shows the backend's overlap conflict (409) under the dates", async () => {
    renderForm();
    await createRoom();
    mockFetch.mockRejectedValueOnce(
      new ApiError(409, "These dates overlap an existing bookable range (2026-12-01 to 2026-12-31)"),
    );
    addRange("2026-12-05", "2026-12-06");
    expect(
      await screen.findByText("These dates overlap an existing bookable range (2026-12-01 to 2026-12-31)"),
    ).toBeInTheDocument();
  });

  it("starts a fresh empty form for another room", async () => {
    renderForm();
    await createRoom();
    fireEvent.click(screen.getByRole("button", { name: "Create another room" }));
    await waitFor(() => expect(screen.getByLabelText(/^Room number or name/)).toHaveValue(""));
  });
});
