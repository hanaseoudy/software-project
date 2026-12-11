import { fireEvent, render, screen, waitFor } from "@testing-library/react";

import { useCurrentUser } from "@/components/auth";
import { ApiError, apiFetch } from "@/lib/api";

import { defaultRange, HotelHome, validateRange } from "./hotel-home";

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

const PAGE = {
  items: [
    {
      roomId: "r1",
      roomNumber: "A101",
      type: "Double",
      isActive: true,
      periods: [
        { status: "AVAILABLE", startDate: "2030-01-01", endDate: "2030-01-04" },
        { status: "BOOKED", startDate: "2030-01-05", endDate: "2030-01-07", reservationReference: "HB-1042", reservationStatus: "CONFIRMED" },
        { status: "BLOCKED", startDate: "2030-01-08", endDate: "2030-01-09" },
      ],
    },
    { roomId: "r2", roomNumber: "B202", type: "Suite", isActive: false, periods: [] },
  ],
  total: 12,
  page: 1,
  pageSize: 10,
  totalPages: 2,
};

beforeEach(() => {
  mockFetch.mockReset();
  mockUser.mockReturnValue(MODERATOR as never);
});

describe("helpers", () => {
  it("defaultRange is today and the next 13 days, by the local date", () => {
    expect(defaultRange(new Date(2030, 0, 1, 10, 0))).toEqual({ startDate: "2030-01-01", endDate: "2030-01-14" });
    // Late in the evening and early in the morning keep the local day, whatever UTC says.
    expect(defaultRange(new Date(2030, 0, 1, 23, 59)).startDate).toBe("2030-01-01");
    expect(defaultRange(new Date(2030, 0, 1, 0, 1)).startDate).toBe("2030-01-01");
    expect(defaultRange(new Date(2030, 0, 25, 12, 0)).endDate).toBe("2030-02-07");
  });

  it("validateRange needs both days and not an end before the start", () => {
    expect(validateRange("", "")).toEqual({ startDate: ["Choose the first day."], endDate: ["Choose the last day."] });
    expect(validateRange("2030-01-05", "2030-01-04").endDate).toEqual(["The last day cannot be before the first day."]);
    expect(validateRange("2030-01-05", "2030-01-05")).toEqual({});
  });
});

describe("HTL-9 / HTL-08: hotel moderator home", () => {
  it("links to the profile, policies, rooms, reservations and reviews", async () => {
    mockFetch.mockResolvedValue(PAGE);
    render(<HotelHome />);

    const nav = screen.getByRole("navigation", { name: "Hotel pages" });
    expect(nav.querySelector('a[href="/hotel/profile"]')).not.toBeNull();
    expect(nav.querySelector('a[href="/hotel/policies"]')).not.toBeNull();
    expect(nav.querySelector('a[href="/hotel/rooms/new"]')).not.toBeNull();
    expect(nav.querySelector('a[href="/hotel/reservations"]')).not.toBeNull();
    expect(nav.querySelector('a[href="/hotel/reviews"]')).not.toBeNull();
    await screen.findByText(/Room A101/);
  });

  it("loads the moderator's own hotel for the default range and shows Available, Booked with reference and Blocked", async () => {
    mockFetch.mockResolvedValue(PAGE);
    render(<HotelHome />);

    expect(await screen.findByText(/Room A101, Double/)).toBeInTheDocument();
    const url = String(mockFetch.mock.calls[0][0]);
    expect(url).toContain("/hotels/hotel-1/availability?");
    expect(url).toContain("page=1");
    expect(url).toMatch(/startDate=\d{4}-\d{2}-\d{2}/);
    expect(screen.getByText("Available")).toBeInTheDocument();
    expect(screen.getByText(/reservation HB-1042\)/)).toBeInTheDocument();
    expect(screen.getByText("Blocked")).toBeInTheDocument();
    expect(screen.getByText(/Room B202, Suite \(deactivated\)/)).toBeInTheDocument();
    expect(screen.getByText("Not open for booking on these days.")).toBeInTheDocument();
  });

  it("marks a reservation that is waiting for payment", async () => {
    mockFetch.mockResolvedValue({
      ...PAGE,
      items: [{ ...PAGE.items[0], periods: [{ status: "BOOKED", startDate: "2030-01-05", endDate: "2030-01-07", reservationReference: "HB-9", reservationStatus: "PENDING_PAYMENT" }] }],
    });
    render(<HotelHome />);

    expect(await screen.findByText(/reservation HB-9, waiting for payment/)).toBeInTheDocument();
  });

  it("asks for the chosen dates and refuses an end before the start without a request", async () => {
    mockFetch.mockResolvedValue(PAGE);
    render(<HotelHome />);
    await screen.findByText(/Room A101/);

    fireEvent.change(screen.getByLabelText("From"), { target: { value: "2030-02-10" } });
    fireEvent.change(screen.getByLabelText("To"), { target: { value: "2030-02-01" } });
    fireEvent.click(screen.getByRole("button", { name: "Show rooms" }));

    expect(screen.getByText("The last day cannot be before the first day.")).toBeInTheDocument();
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  it("loads the chosen range from page 1", async () => {
    mockFetch.mockResolvedValue(PAGE);
    render(<HotelHome />);
    await screen.findByText(/Room A101/);

    fireEvent.change(screen.getByLabelText("From"), { target: { value: "2030-02-01" } });
    fireEvent.change(screen.getByLabelText("To"), { target: { value: "2030-02-10" } });
    fireEvent.click(screen.getByRole("button", { name: "Show rooms" }));

    await waitFor(() =>
      expect(mockFetch).toHaveBeenLastCalledWith("/hotels/hotel-1/availability?startDate=2030-02-01&endDate=2030-02-10&page=1"),
    );
  });

  it("shows the backend's field errors next to the dates", async () => {
    mockFetch.mockRejectedValueOnce(new ApiError(400, "Validation failed", { endDate: ["End date is too far from the start date"] }));
    render(<HotelHome />);

    expect(await screen.findByText("End date is too far from the start date")).toBeInTheDocument();
  });

  it("GEN-05: moves to the next page of rooms", async () => {
    mockFetch.mockResolvedValue(PAGE);
    render(<HotelHome />);
    await screen.findByText(/Room A101/);

    fireEvent.click(screen.getByRole("button", { name: /next/i }));

    await waitFor(() => expect(String(mockFetch.mock.calls.at(-1)?.[0])).toContain("page=2"));
  });

  it("shows an empty state with a link to add a room", async () => {
    mockFetch.mockResolvedValue({ ...PAGE, items: [], total: 0, totalPages: 0 });
    render(<HotelHome />);

    expect(await screen.findByText("No rooms yet")).toBeInTheDocument();
    expect(screen.getAllByRole("link", { name: "Add a room" }).length).toBeGreaterThan(0);
  });

  it("shows an error with retry when the rooms cannot load", async () => {
    mockFetch.mockRejectedValueOnce(new ApiError(403, "Not assigned to this hotel"));
    render(<HotelHome />);

    expect(await screen.findByText(/Not assigned to this hotel/)).toBeInTheDocument();
    mockFetch.mockResolvedValueOnce(PAGE);
    fireEvent.click(screen.getByRole("button", { name: /try again|retry/i }));

    expect(await screen.findByText(/Room A101, Double/)).toBeInTheDocument();
    expect(mockFetch).toHaveBeenCalledTimes(2);
    expect(screen.queryByText(/Not assigned to this hotel/)).not.toBeInTheDocument();
  });

  it("shows a loading state while the rooms load", async () => {
    mockFetch.mockReturnValue(new Promise(() => {}));
    render(<HotelHome />);

    expect(screen.getByText("Loading rooms")).toBeInTheDocument();
  });

  it("says so when no hotel is linked to the account, and sends no request", () => {
    mockUser.mockReturnValue({ ...MODERATOR, user: { ...MODERATOR.user, providerId: null } } as never);
    render(<HotelHome />);

    expect(screen.getByText("No hotel is linked to your account")).toBeInTheDocument();
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it("shows a loading state while the user loads", () => {
    mockUser.mockReturnValue({ ...MODERATOR, status: "loading", user: null } as never);
    render(<HotelHome />);

    expect(screen.getByText("Loading your hotel")).toBeInTheDocument();
    expect(mockFetch).not.toHaveBeenCalled();
  });
});
