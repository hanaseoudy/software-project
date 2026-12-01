import type { Metadata } from "next";

import { SessionRecovery } from "@/components/auth";
import { ErrorState } from "@/components/feedback";
import { isApiError, isUnauthorized } from "@/lib/api";
import { serverFetch } from "@/lib/api/server";
import type { CurrentUser } from "@/lib/auth/types";

import { EditRoom } from "./edit-room";
import { findRoom } from "./find-room";
import type { HotelRoom } from "./room-rules";

// HTL-13 (HTL-04, HTL-05, HTL-06): /hotel/rooms/[roomId]. Hotel moderators only: the hotel
// layout's RouteGuard and the backend's ownership check on every room call. PDF §9
// moderator dashboards: Dynamic SSR, so the room is loaded on the server with
// GET /api/hotels/:id/rooms (BE-4: the moderator's room list with each room's bookable
// ranges and blocks; there is no single-room endpoint, so the pages are read until the
// room is found). Errors follow frontend/README.md: ApiError is never re-thrown.
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Edit room",
};

export default async function EditRoomPage({ params }: { params: Promise<{ roomId: string }> }) {
  const { roomId } = await params;

  let hotelId: string | null;
  let room: HotelRoom | null;
  try {
    const me = await serverFetch<CurrentUser>("/auth/me");
    hotelId = me.providerType === "hotel" ? (me.providerId ?? null) : null;
    room = hotelId ? await findRoom(hotelId, roomId) : null;
  } catch (error) {
    if (isUnauthorized(error)) return <SessionRecovery />;
    return (
      <Shell>
        <ErrorState
          title="We couldn't load this room"
          message={isApiError(error) ? error.message : "Something went wrong. Please try again."}
          backHref={`/hotel/rooms/${encodeURIComponent(roomId)}`}
          backLabel="Try again"
        />
      </Shell>
    );
  }

  if (!hotelId) {
    return (
      <Shell>
        <ErrorState
          title="No hotel is linked to your account"
          message="Ask an admin to link your moderator account to a hotel, then try again."
          backHref="/hotel"
        />
      </Shell>
    );
  }

  if (!room) {
    return (
      <Shell>
        <ErrorState
          title="Room not found"
          message="This room doesn't exist in your hotel, or it was deleted."
          backHref="/hotel"
          backLabel="Back to the dashboard"
        />
      </Shell>
    );
  }

  return (
    <Shell title={`Room ${room.roomNumber}`}>
      <EditRoom hotelId={hotelId} initialRoom={room} />
    </Shell>
  );
}

function Shell({ title = "Edit room", children }: { title?: string; children: React.ReactNode }) {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-4 py-10">
      <h1 className="text-3xl sm:text-4xl">{title}</h1>
      {children}
    </main>
  );
}
