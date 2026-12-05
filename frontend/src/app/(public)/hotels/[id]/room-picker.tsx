"use client";

// HTL-2 (HTL-15): the free rooms for the chosen dates, with a checkbox on each. The chosen
// rooms stay in the URL (?rooms=a,b) when the user goes to another page of rooms, and the
// Book link carries the dates and rooms to /hotels/[id]/book (HTL-3).
//   - registered user: "Book selected rooms" -> /hotels/[id]/book?checkIn=…&checkOut=…&rooms=…
//   - guest: the same button goes to /login and comes back to the booking page (ACC-10)
//   - moderator or admin: only registered users can book, so they just see the rooms.

import { BedDouble, Users } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { useCurrentUser } from "@/components/auth";
import { Pagination } from "@/components/pagination";
import { Button, buttonVariants } from "@/components/ui/button";
import { formatMoney } from "@/lib/format";
import { cn } from "@/lib/utils";

import { bookHref, detailsHref, loginToBookHref, type AvailableRoomsPage, type Stay } from "./hotel-types";

interface Props {
  hotelId: string;
  stay: Stay;
  rooms: AvailableRoomsPage;
  initialSelected: string[];
  reviewsPage: number;
}

export function RoomPicker({ hotelId, stay, rooms, initialSelected, reviewsPage }: Props) {
  const router = useRouter();
  const { user, status } = useCurrentUser();
  const [selected, setSelected] = useState<string[]>(initialSelected);

  const toggle = (id: string) =>
    setSelected((current) => (current.includes(id) ? current.filter((x) => x !== id) : [...current, id]));

  const canBook = status === "guest" || (status === "authenticated" && user?.role === "user");
  const bookLink =
    status === "guest" ? loginToBookHref(hotelId, stay, selected) : bookHref(hotelId, stay, selected);
  const count = selected.length;

  return (
    <div className="flex flex-col gap-4">
      <ul className="flex flex-col gap-3" aria-label="Free rooms">
        {rooms.items.map((room) => {
          const checked = selected.includes(room.id);
          return (
            <li key={room.id}>
              <label
                className={cn(
                  "flex cursor-pointer flex-col gap-3 rounded-base border-2 border-border bg-secondary-background p-4 shadow-shadow sm:flex-row sm:items-center sm:justify-between",
                  checked && "bg-sage",
                )}
              >
                <span className="flex items-start gap-3">
                  {canBook && (
                    <input
                      type="checkbox"
                      className="mt-1 size-5 accent-burgundy"
                      checked={checked}
                      onChange={() => toggle(room.id)}
                      aria-label={`Select ${room.type} room ${room.roomNumber}`}
                    />
                  )}
                  <span className="flex flex-col gap-1">
                    <span className="font-heading text-base">
                      {room.type} <span className="text-sm font-base">· Room {room.roomNumber}</span>
                    </span>
                    <span className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
                      <span className="flex items-center gap-1">
                        <BedDouble aria-hidden="true" className="size-4" />
                        {room.beds === 1 ? "1 bed" : `${room.beds} beds`}
                      </span>
                      <span className="flex items-center gap-1">
                        <Users aria-hidden="true" className="size-4" />
                        Up to {room.maxOccupancy === 1 ? "1 guest" : `${room.maxOccupancy} guests`}
                      </span>
                    </span>
                  </span>
                </span>
                <span className="flex flex-col sm:items-end sm:text-right">
                  <span>
                    <span className="font-heading text-lg">{formatMoney(room.pricePerNight, room.currency)}</span>
                    <span className="text-sm"> per night</span>
                  </span>
                  <span className="text-sm">
                    {room.nights === 1 ? "1 night" : `${room.nights} nights`}:{" "}
                    <span className="font-heading">{formatMoney(room.totalStayPrice, room.currency)}</span>
                  </span>
                </span>
              </label>
            </li>
          );
        })}
      </ul>

      <Pagination
        page={rooms.page}
        totalPages={rooms.totalPages}
        label="Room pages"
        onPageChange={(page) => router.push(detailsHref(hotelId, { stay, selected, roomsPage: page, reviewsPage }))}
      />

      {canBook ? (
        <div className="flex flex-wrap items-center gap-3">
          {count > 0 ? (
            <Link href={bookLink} className={cn(buttonVariants())}>
              Book {count === 1 ? "1 selected room" : `${count} selected rooms`}
            </Link>
          ) : (
            <Button type="button" disabled>
              Book selected rooms
            </Button>
          )}
          <p className="text-sm" aria-live="polite">
            {count === 0 ? "Select one or more rooms to book." : status === "guest" ? "You will log in first." : null}
          </p>
        </div>
      ) : status === "authenticated" ? (
        <p className="text-sm">Only registered users can book rooms.</p>
      ) : null}
    </div>
  );
}
