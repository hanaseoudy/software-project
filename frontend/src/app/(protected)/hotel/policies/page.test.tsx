import { render, screen } from "@testing-library/react";

import { ApiError } from "@/lib/api";
import { serverFetch } from "@/lib/api/server";

import HotelPoliciesPage from "./page";

jest.mock("@/lib/api/server", () => ({ serverFetch: jest.fn() }));
jest.mock("@/components/auth", () => ({ SessionRecovery: () => <p>session recovery</p> }));
jest.mock("./policies-form", () => ({
  PoliciesForm: ({ hotelId, initialPolicies }: { hotelId: string; initialPolicies: object }) => (
    <p>
      form for {hotelId}: {JSON.stringify(initialPolicies)}
    </p>
  ),
}));
const mockServerFetch = serverFetch as jest.MockedFunction<typeof serverFetch>;

const ME = { id: "u1", role: "moderator", providerType: "hotel", providerId: "hotel-1" };
const HOTEL = {
  id: "hotel-1",
  name: "Nile Palace",
  checkInTime: "14:00",
  checkOutTime: "12:00",
  cancellationTiers: [{ daysBeforeCheckIn: 7, refundPercentage: 50 }],
  amenities: ["wifi"],
};

function routes(map: Record<string, unknown>) {
  mockServerFetch.mockImplementation(async (path: string) => {
    const value = map[path];
    if (value === undefined) throw new Error(`unexpected ${path}`);
    if (value instanceof Error) throw value;
    return value as never;
  });
}

beforeEach(() => mockServerFetch.mockReset());

describe("/hotel/policies page (HTL-11)", () => {
  it("loads the moderator's hotel and passes only its policies to the form", async () => {
    routes({ "/auth/me": ME, "/hotels/hotel-1": HOTEL });
    render(await HotelPoliciesPage());
    expect(screen.getByRole("heading", { name: "Hotel policies" })).toBeInTheDocument();
    expect(screen.getByText("Nile Palace")).toBeInTheDocument();
    expect(
      screen.getByText(
        'form for hotel-1: {"checkInTime":"14:00","checkOutTime":"12:00","cancellationTiers":[{"daysBeforeCheckIn":7,"refundPercentage":50}]}',
      ),
    ).toBeInTheDocument();
  });

  it("explains when the account has no hotel, without loading one", async () => {
    routes({ "/auth/me": { ...ME, providerType: null, providerId: null } });
    render(await HotelPoliciesPage());
    expect(screen.getByText("No hotel is linked to your account")).toBeInTheDocument();
    expect(mockServerFetch).toHaveBeenCalledTimes(1);
  });

  it("shows session recovery on 401", async () => {
    routes({ "/auth/me": new ApiError(401, "Unauthorized") });
    render(await HotelPoliciesPage());
    expect(screen.getByText("session recovery")).toBeInTheDocument();
  });

  it("explains a 404 (hotel missing or not active)", async () => {
    routes({ "/auth/me": ME, "/hotels/hotel-1": new ApiError(404, "Hotel not found") });
    render(await HotelPoliciesPage());
    expect(screen.getByText("Your hotel isn't available")).toBeInTheDocument();
  });

  it("does not blame the hotel when /auth/me itself returns 404", async () => {
    routes({ "/auth/me": new ApiError(404, "Not found") });
    render(await HotelPoliciesPage());
    expect(screen.queryByText("Your hotel isn't available")).not.toBeInTheDocument();
    expect(screen.getByText("We couldn't load your policies")).toBeInTheDocument();
  });

  it("shows other errors with the backend message", async () => {
    routes({ "/auth/me": ME, "/hotels/hotel-1": new ApiError(500, "Server error") });
    render(await HotelPoliciesPage());
    expect(screen.getByText("We couldn't load your policies")).toBeInTheDocument();
    expect(screen.getByText("Server error")).toBeInTheDocument();
  });
});
