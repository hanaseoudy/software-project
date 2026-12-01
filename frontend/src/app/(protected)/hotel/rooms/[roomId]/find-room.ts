import type { Paginated } from "@/lib/api";
import { serverFetch } from "@/lib/api/server";

import type { HotelRoom } from "./room-rules";

// HTL-13: GET /api/hotels/:id/rooms (BE-4) is the moderator's paginated room list; there
// is no single-room endpoint, so the pages are read until the room is found.
/** Safety limit: 50 pages = 500 rooms. */
const MAX_PAGES = 50;

export async function findRoom(hotelId: string, roomId: string): Promise<HotelRoom | null> {
  const base = `/hotels/${encodeURIComponent(hotelId)}/rooms`;
  for (let page = 1; page <= MAX_PAGES; page += 1) {
    const result = await serverFetch<Paginated<HotelRoom>>(`${base}?page=${page}`);
    const room = result.items.find((item) => item.id === roomId);
    if (room) return room;
    if (page >= result.totalPages) return null;
  }
  return null;
}
