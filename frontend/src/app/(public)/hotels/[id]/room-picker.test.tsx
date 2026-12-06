import { fireEvent, render, screen, within } from "@testing-library/react";

import { useCurrentUser } from "@/components/auth";

import type { AvailableRoomsPage } from "./hotel-types";
import { RoomPicker } from "./room-picker";

const mockPush = jest.fn();
jest.mock("next/navigation", () => ({ useRouter: () => ({ push: mockPush }) }));
jest.mock("@/components/auth", () => ({ useCurrentUser: jest.fn() }));
const mockUser = useCurrentUser as jest.Mock;

const STAY = { checkIn: "2026-12-20", checkOut: "2026-12-23" };
const room = (id: string, extra: object = {}) => ({
  id,
  roomNumber: `A${id}`,
  type: "Double",
  beds: 2,
  maxOccupancy: 3,
  pricePerNight: 100,
  currency: "USD",
  nights: 3,
  totalStayPrice: 300,
  ...extra,
});
const PAGE = (items: object[], extra: object = {}): AvailableRoomsPage =>
  ({ items, total: items.length, page: 1, pageSize: 10, totalPages: 1, ...extra }) as AvailableRoomsPage;

function renderPicker(rooms = PAGE([room("1"), room("2", { type: "Suite", beds: 1, maxOccupancy: 1, pricePerNight: 250.5, totalStayPrice: 751.5 })]), selected: string[] = []) {
  render(<RoomPicker hotelId="h1" stay={STAY} rooms={rooms} initialSelected={selected} reviewsPage={1} />);
}

beforeEach(() => {
  mockPush.mockReset();
  mockUser.mockReturnValue({ status: "authenticated", user: { id: "u1", role: "user" } });
});

describe("RoomPicker (HTL-15)", () => {
  it("shows each free room with type, beds, occupancy, price per night and the total for the stay", () => {
    renderPicker();
    const items = within(screen.getByRole("list", { name: "Free rooms" })).getAllByRole("listitem");
    expect(items).toHaveLength(2);
    expect(within(items[0]).getByText("Double")).toBeInTheDocument();
    expect(within(items[0]).getByText("2 beds")).toBeInTheDocument();
    expect(within(items[0]).getByText("Up to 3 guests")).toBeInTheDocument();
    expect(within(items[0]).getByText("USD 100.00")).toBeInTheDocument();
    expect(within(items[0]).getByText("3 nights:")).toBeInTheDocument();
    expect(within(items[0]).getByText("USD 300.00")).toBeInTheDocument();
    expect(within(items[1]).getByText("1 bed")).toBeInTheDocument();
    expect(within(items[1]).getByText("Up to 1 guest")).toBeInTheDocument();
    expect(within(items[1]).getByText("USD 751.50")).toBeInTheDocument();
  });

  it("links a registered user to the booking page with the dates and every chosen room", () => {
    renderPicker();
    expect(screen.getByRole("button", { name: "Book selected rooms" })).toBeDisabled();
    fireEvent.click(screen.getByLabelText("Select Double room A1"));
    fireEvent.click(screen.getByLabelText("Select Suite room A2"));
    expect(screen.getByRole("link", { name: "Book 2 selected rooms" })).toHaveAttribute(
      "href",
      "/hotels/h1/book?checkIn=2026-12-20&checkOut=2026-12-23&rooms=1%2C2",
    );
    fireEvent.click(screen.getByLabelText("Select Double room A1"));
    expect(screen.getByRole("link", { name: "Book 1 selected room" })).toHaveAttribute(
      "href",
      "/hotels/h1/book?checkIn=2026-12-20&checkOut=2026-12-23&rooms=2",
    );
  });

  it("starts with the rooms from the URL already selected", () => {
    renderPicker(undefined, ["2"]);
    expect(screen.getByLabelText("Select Suite room A2")).toBeChecked();
    expect(screen.getByLabelText("Select Double room A1")).not.toBeChecked();
  });

  it("sends a guest to log in and back to the booking page (ACC-10)", () => {
    mockUser.mockReturnValue({ status: "guest", user: null });
    renderPicker();
    fireEvent.click(screen.getByLabelText("Select Double room A1"));
    const link = screen.getByRole("link", { name: "Book 1 selected room" });
    const href = link.getAttribute("href")!;
    expect(href.startsWith("/login?")).toBe(true);
    expect(new URLSearchParams(href.split("?")[1]).get("returnTo")).toBe(
      "/hotels/h1/book?checkIn=2026-12-20&checkOut=2026-12-23&rooms=1",
    );
    expect(screen.getByText("You will log in first.")).toBeInTheDocument();
  });

  it("does not offer booking to moderators and admins", () => {
    mockUser.mockReturnValue({ status: "authenticated", user: { id: "m1", role: "moderator" } });
    renderPicker();
    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Book/ })).not.toBeInTheDocument();
    expect(screen.getByText("Only registered users can book rooms.")).toBeInTheDocument();
    expect(screen.getByText("Double")).toBeInTheDocument();
  });

  it("keeps the chosen rooms in the URL when going to another page of rooms (GEN-05)", () => {
    renderPicker(PAGE([room("1")], { total: 12, totalPages: 2 }));
    fireEvent.click(screen.getByLabelText("Select Double room A1"));
    fireEvent.click(within(screen.getByRole("navigation", { name: "Room pages" })).getByRole("button", { name: /2/ }));
    expect(mockPush).toHaveBeenCalledWith("/hotels/h1?checkIn=2026-12-20&checkOut=2026-12-23&rooms=1&roomsPage=2");
  });
});
