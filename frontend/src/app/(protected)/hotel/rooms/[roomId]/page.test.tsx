import { render, screen } from "@testing-library/react";

import { ApiError } from "@/lib/api";
import { serverFetch } from "@/lib/api/server";

import EditRoomPage from "./page";

jest.mock("@/lib/api/server", () => ({ serverFetch: jest.fn() }));
jest.mock("@/components/auth", () => ({ SessionRecovery: () => <p>session recovery</p> }));
jest.mock("./edit-room", () => ({
  EditRoom: ({ hotelId, initialRoom }: { hotelId: string; initialRoom: { id: string } }) => (
    <p>
      editor for {initialRoom.id} in {hotelId}
    </p>
  ),
}));
const mockServerFetch = serverFetch as jest.MockedFunction<typeof serverFetch>;

const ME = { id: "u1", role: "moderator", providerType: "hotel", providerId: "hotel-1" };
const room = (id: string, roomNumber: string) => ({ id, roomNumber, availabilityRanges: [], blocks: [] });

function routes(map: Record<string, unknown>) {
  mockServerFetch.mockImplementation(async (path: string) => {
    if (!(path in map)) throw new Error(`unexpected ${path}`);
    const value = map[path];
    if (value instanceof Error) throw value;
    return value as never;
  });
}

async function renderPage(roomId = "room-9") {
  render(await EditRoomPage({ params: Promise.resolve({ roomId }) }));
}

beforeEach(() => mockServerFetch.mockReset());

describe("/hotel/rooms/[roomId] page (HTL-13)", () => {
  it("finds the room in the moderator's hotel, reading later pages when needed", async () => {
    routes({
      "/auth/me": ME,
      "/hotels/hotel-1/rooms?page=1": { items: [room("room-1", "A100")], total: 11, page: 1, pageSize: 10, totalPages: 2 },
      "/hotels/hotel-1/rooms?page=2": { items: [room("room-9", "A101")], total: 11, page: 2, pageSize: 10, totalPages: 2 },
    });
    await renderPage();
    expect(screen.getByRole("heading", { name: "Room A101" })).toBeInTheDocument();
    expect(screen.getByText("editor for room-9 in hotel-1")).toBeInTheDocument();
  });

  it("shows Room not found when no page has the room", async () => {
    routes({
      "/auth/me": ME,
      "/hotels/hotel-1/rooms?page=1": { items: [room("room-1", "A100")], total: 1, page: 1, pageSize: 10, totalPages: 1 },
    });
    await renderPage();
    expect(screen.getByText("Room not found")).toBeInTheDocument();
    expect(mockServerFetch).toHaveBeenCalledTimes(2);
  });

  it("explains when the account has no hotel", async () => {
    routes({ "/auth/me": { ...ME, providerType: null, providerId: null } });
    await renderPage();
    expect(screen.getByText("No hotel is linked to your account")).toBeInTheDocument();
  });

  it("shows session recovery on 401", async () => {
    routes({ "/auth/me": new ApiError(401, "Unauthorized") });
    await renderPage();
    expect(screen.getByText("session recovery")).toBeInTheDocument();
  });

  it("shows the backend message on 403", async () => {
    routes({ "/auth/me": ME, "/hotels/hotel-1/rooms?page=1": new ApiError(403, "You can only manage your own hotel") });
    await renderPage();
    expect(screen.getByText("We couldn't load this room")).toBeInTheDocument();
    expect(screen.getByText("You can only manage your own hotel")).toBeInTheDocument();
  });
});
