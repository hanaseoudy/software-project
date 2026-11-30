"use client";

// HTL-3 (HTL-16, HTL-18): choose the free rooms, give each room its adults and children
// (ages 0–17) and send them with POST /api/hotel-bookings. The backend holds all rooms
// together for 10 minutes as one Pending Payment reservation, or holds nothing if any room
// was taken in the meantime (409). Agreed decision: this submit is the "proceed to
// checkout" click, so on success the user goes on to the checkout summary.

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";

import { Spinner } from "@/components/feedback";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { apiFetch, isApiError, type FieldErrors } from "@/lib/api";
import { formatMoney } from "@/lib/format";
import { cn } from "@/lib/utils";

import {
  NEW_ROOM_GUESTS,
  toHoldBody,
  totalPrice,
  validateSelection,
  type AvailableRoom,
  type RoomGuests,
  type Selection,
} from "./booking-rules";

interface HeldReservation {
  _id?: string;
  id?: string;
}

export interface BookingFormProps {
  hotelId: string;
  checkIn: string;
  checkOut: string;
  nights: number;
  rooms: AvailableRoom[];
  initial: Selection;
  /** The link back to the hotel page with the same dates (to change dates or pick again). */
  backHref: string;
}

const selectClass =
  "flex h-10 w-full rounded-base border-2 border-border bg-secondary-background px-3 py-2 text-sm font-base text-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:cursor-not-allowed disabled:opacity-50";

function range(max: number) {
  return Array.from({ length: max + 1 }, (_, n) => n);
}

export function BookingForm({ hotelId, checkIn, checkOut, nights, rooms, initial, backHref }: BookingFormProps) {
  const router = useRouter();
  const [selection, setSelection] = useState<Selection>(initial);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<{ message: string; taken: boolean } | null>(null);
  const [saving, setSaving] = useState(false);

  const chosen = rooms.filter((room) => selection[room.id]);
  const total = totalPrice(rooms, selection, nights);
  const currency = chosen[0]?.currency ?? rooms[0]?.currency;

  function toggle(room: AvailableRoom, on: boolean) {
    setSelection((current) => {
      const next = { ...current };
      if (on) next[room.id] = { ...NEW_ROOM_GUESTS };
      else delete next[room.id];
      return next;
    });
    setErrors({});
  }

  function setGuests(roomId: string, key: keyof RoomGuests, value: number) {
    setSelection((current) => ({ ...current, [roomId]: { ...current[roomId], [key]: value } }));
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);
    const clientErrors = validateSelection(rooms, selection);
    setErrors(clientErrors);
    if (Object.keys(clientErrors).length > 0) return;

    setSaving(true);
    try {
      const held = await apiFetch<HeldReservation>("/hotel-bookings", {
        method: "POST",
        json: toHoldBody(hotelId, checkIn, checkOut, rooms, selection),
      });
      const reservationId = held?._id ?? held?.id;
      if (!reservationId) {
        setFormError({ message: "Your rooms may be held, but we couldn't open the checkout. Check your hotel bookings.", taken: false });
        setSaving(false);
        return;
      }
      router.push(`/checkout/hotel/${encodeURIComponent(reservationId)}/summary`);
    } catch (error) {
      // The hold endpoint answers with one message (400, 403, 404 or 409), not field errors.
      if (isApiError(error) && error.status === 409) {
        setFormError({
          message: `${error.message}. Nothing was held. Check which rooms are still free and try again.`,
          taken: true,
        });
      } else {
        setFormError({
          message: isApiError(error) ? error.message : "We couldn't hold your rooms. Please try again.",
          taken: isApiError(error) && error.status === 404,
        });
      }
      setSaving(false);
    }
  }

  return (
    <form noValidate onSubmit={handleSubmit} className="flex flex-col gap-6" aria-busy={saving || undefined}>
      <fieldset className="flex flex-col gap-4" aria-describedby={errors.rooms ? "rooms-error" : undefined}>
        <legend className="mb-2 font-display text-xl text-main">Choose your rooms</legend>
        {errors.rooms && (
          <p id="rooms-error" role="alert" className="text-sm font-heading text-main">
            {errors.rooms[0]}
          </p>
        )}
        {rooms.map((room) => {
          const guests = selection[room.id];
          const roomError = errors[`rooms.${room.id}`]?.[0];
          const errorId = `room-${room.id}-error`;
          return (
            <Card key={room.id} className={cn(guests && "bg-secondary-background")}>
              <CardContent className="flex flex-col gap-4 pt-6">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <label className="flex items-start gap-3">
                    <input
                      type="checkbox"
                      className="mt-1 size-5 accent-main"
                      checked={!!guests}
                      disabled={saving}
                      onChange={(event) => toggle(room, event.target.checked)}
                    />
                    <span className="flex flex-col">
                      <span className="font-heading">
                        Room {room.roomNumber} · {room.type}
                      </span>
                      <span className="text-sm">
                        {room.beds} {room.beds === 1 ? "bed" : "beds"} · up to {room.maxOccupancy}{" "}
                        {room.maxOccupancy === 1 ? "guest" : "guests"}
                      </span>
                    </span>
                  </label>
                  <p className="text-sm sm:text-right">
                    <span className="font-heading">{formatMoney(room.pricePerNight, room.currency)}</span> per night
                  </p>
                </div>

                {guests && (
                  <div className="grid gap-4 sm:grid-cols-2">
                    <label className="flex flex-col gap-1 text-sm font-heading">
                      Adults in room {room.roomNumber}
                      <select
                        className={selectClass}
                        value={guests.adults}
                        disabled={saving}
                        aria-invalid={roomError ? true : undefined}
                        aria-describedby={roomError ? errorId : undefined}
                        onChange={(event) => setGuests(room.id, "adults", Number(event.target.value))}
                      >
                        {range(room.maxOccupancy).map((n) => (
                          <option key={n} value={n}>
                            {n}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="flex flex-col gap-1 text-sm font-heading">
                      Children (ages 0–17) in room {room.roomNumber}
                      <select
                        className={selectClass}
                        value={guests.children}
                        disabled={saving}
                        aria-invalid={roomError ? true : undefined}
                        aria-describedby={roomError ? errorId : undefined}
                        onChange={(event) => setGuests(room.id, "children", Number(event.target.value))}
                      >
                        {range(room.maxOccupancy).map((n) => (
                          <option key={n} value={n}>
                            {n}
                          </option>
                        ))}
                      </select>
                    </label>
                    {roomError && (
                      <p id={errorId} className="text-sm font-heading text-main sm:col-span-2">
                        {roomError}
                      </p>
                    )}
                  </div>
                )}
              </CardContent>
            </Card>
          );
        })}
      </fieldset>

      <Card>
        <CardHeader>
          <CardTitle className="font-display text-xl">Price</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          {chosen.length === 0 ? (
            <p className="text-sm">No rooms chosen yet.</p>
          ) : (
            <ul className="flex flex-col gap-1 text-sm" aria-label="Price per room">
              {chosen.map((room) => (
                <li key={room.id} className="flex justify-between gap-4">
                  <span>
                    Room {room.roomNumber}: {nights} {nights === 1 ? "night" : "nights"} ×{" "}
                    {formatMoney(room.pricePerNight, room.currency)}
                  </span>
                  <span className="whitespace-nowrap">{formatMoney((Math.round(room.pricePerNight * 100) * nights) / 100, room.currency)}</span>
                </li>
              ))}
            </ul>
          )}
          <p className="flex justify-between gap-4 border-t-2 border-border pt-3 font-heading">
            <span>Total</span>
            <span data-testid="booking-total">{formatMoney(total, currency)}</span>
          </p>
          <p className="text-sm">
            When you continue, these rooms are held for you for 10 minutes while you check out and pay.
          </p>
        </CardContent>
      </Card>

      {formError && (
        <div role="alert" className="flex flex-col gap-2 rounded-base border-2 border-border bg-secondary-background p-4">
          <p className="font-heading text-main">{formError.message}</p>
          {formError.taken && (
            <button type="button" className="self-start text-sm underline" onClick={() => router.refresh()}>
              Show the rooms that are free now
            </button>
          )}
        </div>
      )}

      <div className="flex flex-wrap gap-3">
        <Button type="submit" disabled={saving}>
          {saving && <Spinner />}
          Continue to checkout
        </Button>
        <Link href={backHref} className={buttonVariants({ variant: "secondary" })}>
          Back to the hotel
        </Link>
      </div>
    </form>
  );
}
