import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";

import { ToastProvider } from "@/components/feedback";
import { ApiError, apiFetch } from "@/lib/api";

import { EditRoom } from "./edit-room";
import type { HotelRoom } from "./room-rules";

jest.mock("@/lib/api", () => {
  const actual = jest.requireActual("@/lib/api");
  return { ...actual, apiFetch: jest.fn() };
});
const push = jest.fn();
jest.mock("next/navigation", () => ({ useRouter: () => ({ push, refresh: jest.fn() }) }));

const mockFetch = apiFetch as jest.MockedFunction<typeof apiFetch>;
const BASE = "/hotels/hotel-1/rooms/room-9";

const ROOM: HotelRoom = {
  id: "room-9",
  hotelId: "hotel-1",
  roomNumber: "A101",
  type: "Double",
  beds: 2,
  maxOccupancy: 3,
  pricePerNight: 120.5,
  currency: "USD",
  isActive: true,
  availabilityRanges: [{ id: "r1", type: "available", startDate: "2026-12-10", endDate: "2026-12-20" }],
  blocks: [
    { id: "b1", type: "blocked", startDate: "2027-01-03", endDate: "2027-01-05", reason: "Maintenance" },
    { id: "b0", type: "blocked", startDate: "2026-12-20", endDate: "2026-12-20", reason: "" },
  ],
};

beforeEach(() => {
  mockFetch.mockReset();
  push.mockReset();
});

function renderPage(room: HotelRoom = ROOM) {
  render(
    <ToastProvider>
      <EditRoom hotelId="hotel-1" initialRoom={room} />
    </ToastProvider>,
  );
}

async function confirmIn(triggerName: string, confirmName: string) {
  fireEvent.click(screen.getByRole("button", { name: triggerName }));
  const dialog = await screen.findByRole("alertdialog");
  fireEvent.click(within(dialog).getByRole("button", { name: confirmName }));
  return dialog;
}

describe("EditRoom: details (HTL-05)", () => {
  it("starts from the room and saves only the changed fields", async () => {
    mockFetch.mockResolvedValueOnce({ ...ROOM, pricePerNight: 99 });
    renderPage();
    expect(screen.getByLabelText(/^Beds/)).toHaveValue(2);
    expect(screen.getByLabelText(/^Price per night/)).toHaveValue(120.5);
    fireEvent.change(screen.getByLabelText(/^Price per night/), { target: { value: "99" } });
    fireEvent.click(screen.getByRole("button", { name: "Save details" }));
    expect(await screen.findByText("Room details saved")).toBeInTheDocument();
    expect(mockFetch).toHaveBeenCalledWith(BASE, { method: "PATCH", json: { pricePerNight: 99 } });
    expect(screen.getByText(/Now USD 99.00 per night/)).toBeInTheDocument();
  });

  it("shows client errors and sends nothing", () => {
    renderPage();
    fireEvent.change(screen.getByLabelText(/^Beds/), { target: { value: "0" } });
    fireEvent.click(screen.getByRole("button", { name: "Save details" }));
    expect(screen.getByText("Beds must be at least 1.")).toBeInTheDocument();
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it("says when nothing changed", () => {
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Save details" }));
    expect(screen.getByText("Nothing to save: no field was changed.")).toBeInTheDocument();
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it("shows backend field errors next to the field (GEN-02)", async () => {
    mockFetch.mockRejectedValueOnce(new ApiError(400, "Validation failed", { maxOccupancy: ["Maximum occupancy must be at most 100"] }));
    renderPage();
    fireEvent.change(screen.getByLabelText(/^Maximum guests/), { target: { value: "4" } });
    fireEvent.click(screen.getByRole("button", { name: "Save details" }));
    expect(await screen.findByText("Maximum occupancy must be at most 100")).toBeInTheDocument();
  });
});

describe("EditRoom: bookable dates (HTL-04, HTL-05)", () => {
  it("adds a range with POST and lists it", async () => {
    mockFetch.mockResolvedValueOnce({ id: "r2", type: "available", startDate: "2027-02-01", endDate: "2027-02-10" });
    renderPage();
    fireEvent.change(screen.getAllByLabelText(/^First day/)[0], { target: { value: "2027-02-01" } });
    fireEvent.change(screen.getAllByLabelText(/^Last day/)[0], { target: { value: "2027-02-10" } });
    fireEvent.click(screen.getByRole("button", { name: "Add dates" }));
    const list = await screen.findByRole("list", { name: "Bookable date ranges" });
    await waitFor(() => expect(within(list).getByText("2027-02-01 to 2027-02-10")).toBeInTheDocument());
    expect(mockFetch).toHaveBeenCalledWith(`${BASE}/availability`, {
      method: "POST",
      json: { startDate: "2027-02-01", endDate: "2027-02-10" },
    });
  });

  it("refuses an overlapping new range without calling the API", () => {
    renderPage();
    fireEvent.change(screen.getAllByLabelText(/^First day/)[0], { target: { value: "2026-12-15" } });
    fireEvent.change(screen.getAllByLabelText(/^Last day/)[0], { target: { value: "2026-12-25" } });
    fireEvent.click(screen.getByRole("button", { name: "Add dates" }));
    expect(screen.getByText("These dates overlap the range 2026-12-10 to 2026-12-20.")).toBeInTheDocument();
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it("edits a range with PATCH and the range id", async () => {
    mockFetch.mockResolvedValueOnce({ id: "r1", type: "available", startDate: "2026-12-10", endDate: "2026-12-31" });
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Edit 2026-12-10 to 2026-12-20" }));
    const list = screen.getByRole("list", { name: "Bookable date ranges" });
    fireEvent.change(within(list).getByLabelText(/^Last day/), { target: { value: "2026-12-31" } });
    fireEvent.click(within(list).getByRole("button", { name: "Save dates" }));
    expect(await within(list).findByText("2026-12-10 to 2026-12-31")).toBeInTheDocument();
    expect(mockFetch).toHaveBeenCalledWith(`${BASE}/availability`, {
      method: "PATCH",
      json: { rangeId: "r1", startDate: "2026-12-10", endDate: "2026-12-31" },
    });
  });

  it("shows the backend's 409 when edited days have a reservation", async () => {
    mockFetch.mockRejectedValueOnce(
      new ApiError(409, "Days taken out of this range have a Confirmed or Pending Payment reservation"),
    );
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Edit 2026-12-10 to 2026-12-20" }));
    const list = screen.getByRole("list", { name: "Bookable date ranges" });
    fireEvent.change(within(list).getByLabelText(/^Last day/), { target: { value: "2026-12-12" } });
    fireEvent.click(within(list).getByRole("button", { name: "Save dates" }));
    expect(await within(list).findByRole("alert")).toHaveTextContent("Confirmed or Pending Payment reservation");
  });

  it("asks before removing a range, then sends DELETE (GEN-03)", async () => {
    mockFetch.mockResolvedValueOnce({ id: "r1" });
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: "Remove 2026-12-10 to 2026-12-20" }));
    const dialog = await screen.findByRole("alertdialog");
    expect(mockFetch).not.toHaveBeenCalled();
    fireEvent.click(within(dialog).getByRole("button", { name: "Remove dates" }));
    await waitFor(() => expect(screen.getByText(/No bookable dates yet/)).toBeInTheDocument());
    expect(mockFetch).toHaveBeenCalledWith(`${BASE}/availability/r1`, { method: "DELETE" });
  });

  it("keeps the range and shows the 409 when a reservation falls in it", async () => {
    mockFetch.mockRejectedValueOnce(new ApiError(409, "A Confirmed or Pending Payment reservation exists in this range"));
    renderPage();
    const dialog = await confirmIn("Remove 2026-12-10 to 2026-12-20", "Remove dates");
    expect(await within(dialog).findByRole("alert")).toHaveTextContent("A Confirmed or Pending Payment reservation exists");
    expect(screen.getByText("2026-12-10 to 2026-12-20")).toBeInTheDocument();
  });
});

describe("EditRoom: blocks (HTL-06)", () => {
  it("lists the blocks and blocks new dates with an optional reason", async () => {
    mockFetch.mockResolvedValueOnce({ id: "b2", type: "blocked", startDate: "2027-03-01", endDate: "2027-03-02", reason: "Renovation" });
    renderPage();
    const blocks = screen.getByRole("list", { name: "Blocked date ranges" });
    expect(within(blocks).getByText("2027-01-03 to 2027-01-05")).toBeInTheDocument();
    fireEvent.change(screen.getAllByLabelText(/^First day/)[1], { target: { value: "2027-03-01" } });
    fireEvent.change(screen.getAllByLabelText(/^Last day/)[1], { target: { value: "2027-03-02" } });
    fireEvent.change(screen.getByLabelText(/^Reason/), { target: { value: " Renovation " } });
    fireEvent.click(screen.getByRole("button", { name: "Block dates" }));
    expect(await within(blocks).findByText("2027-03-01 to 2027-03-02")).toBeInTheDocument();
    expect(within(blocks).getByText("Reason: Renovation")).toBeInTheDocument();
    expect(mockFetch).toHaveBeenCalledWith(`${BASE}/blocks`, {
      method: "POST",
      json: { startDate: "2027-03-01", endDate: "2027-03-02", reason: "Renovation" },
    });
  });

  it("shows each block's reason from the backend, or that none was given", () => {
    renderPage();
    const items = within(screen.getByRole("list", { name: "Blocked date ranges" })).getAllByRole("listitem");
    expect(items[0]).toHaveTextContent("2026-12-20 to 2026-12-20No reason given");
    expect(items[1]).toHaveTextContent("2027-01-03 to 2027-01-05Reason: Maintenance");
  });

  it("shows the 409 when the dates overlap a reservation", async () => {
    mockFetch.mockRejectedValueOnce(new ApiError(409, "These dates overlap a Confirmed or Pending Payment reservation for this room"));
    renderPage();
    fireEvent.change(screen.getAllByLabelText(/^First day/)[1], { target: { value: "2026-12-11" } });
    fireEvent.change(screen.getAllByLabelText(/^Last day/)[1], { target: { value: "2026-12-12" } });
    fireEvent.click(screen.getByRole("button", { name: "Block dates" }));
    expect(await screen.findByText(/overlap a Confirmed or Pending Payment reservation/)).toBeInTheDocument();
  });
});

describe("EditRoom: deactivate and delete (HTL-06, GEN-03)", () => {
  it("deactivates after confirmation and shows the room as deactivated", async () => {
    mockFetch.mockResolvedValueOnce({ ...ROOM, isActive: false });
    renderPage();
    await confirmIn("Deactivate room", "Deactivate room");
    expect(await screen.findByText("Deactivated")).toBeInTheDocument();
    expect(mockFetch).toHaveBeenCalledWith(`${BASE}/deactivate`, { method: "PATCH" });
    await waitFor(() => expect(screen.queryByRole("button", { name: "Deactivate room" })).not.toBeInTheDocument());
  });

  it("does not offer Deactivate for a deactivated room", () => {
    renderPage({ ...ROOM, isActive: false });
    expect(screen.getByText("Deactivated")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Deactivate room" })).not.toBeInTheDocument();
  });

  it("deletes after confirmation and goes back to the dashboard", async () => {
    mockFetch.mockResolvedValueOnce(undefined);
    renderPage();
    await confirmIn("Delete room", "Delete room");
    await waitFor(() => expect(push).toHaveBeenCalledWith("/hotel"));
    expect(mockFetch).toHaveBeenCalledWith(BASE, { method: "DELETE" });
  });

  it("explains that a reserved room can't be deleted (409) and stays on the page", async () => {
    mockFetch.mockRejectedValueOnce(new ApiError(409, "This room has been reserved before; deactivate it instead"));
    renderPage();
    const dialog = await confirmIn("Delete room", "Delete room");
    expect(await within(dialog).findByRole("alert")).toHaveTextContent("deactivate it instead");
    expect(push).not.toHaveBeenCalled();
  });
});
