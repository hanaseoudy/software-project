import type { Metadata } from "next";

import { CreateRoomForm } from "./create-room-form";

// HTL-12 (HTL-03, HTL-04): /hotel/rooms/new. Hotel moderators only: the hotel layout's
// RouteGuard and the backend's ownership check on every room call. PDF §9 moderator
// dashboards: Dynamic SSR + a client form.
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Add a room",
};

export default function CreateRoomPage() {
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-6 px-4 py-10">
      <h1 className="text-3xl sm:text-4xl">Add a room</h1>
      <CreateRoomForm />
    </main>
  );
}
