"use client";

import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { formatAirportDate } from "@/lib/format";

import type { ItineraryHotelGroup, ItineraryHotelValues } from "./itinerary-hotel-search";
import { groupDates } from "./itinerary-hotel-search";

function countError(label: string, value: string): string | undefined {
  return /^\d+$/.test(value.trim()) && Number(value) >= 1 ? undefined : `${label} must be a whole number of at least 1.`;
}

export function ItineraryHotelForm({ groups, values, fieldErrors }: {
  groups: ItineraryHotelGroup[];
  values: ItineraryHotelValues;
  fieldErrors?: Record<string, string[]>;
}) {
  const [selected, setSelected] = useState(values.groupFirstDayId);
  const [guests, setGuests] = useState(values.guests || "1");
  const [rooms, setRooms] = useState(values.rooms || "1");
  const [clientErrors, setClientErrors] = useState<Record<string, string>>({});
  const group = groups.find(item => item.firstDay.id === selected);
  const dates = groupDates(group);
  const error = (field: string) => clientErrors[field] ?? fieldErrors?.[field]?.join(" ");

  function submit(event: React.FormEvent<HTMLFormElement>) {
    const next: Record<string, string> = {};
    if (!selected) next.groupFirstDayId = "Choose a city group.";
    const guestsMessage = countError("Guests", guests);
    if (guestsMessage) next.guests = guestsMessage;
    const roomsMessage = countError("Rooms", rooms);
    if (roomsMessage) next.rooms = roomsMessage;
    setClientErrors(next);
    if (Object.keys(next).length) event.preventDefault();
  }

  return (
    <form method="get" action="" noValidate onSubmit={submit} className="flex flex-col gap-5 rounded-base border-2 border-border bg-secondary-background p-5 shadow-shadow" aria-label="Search hotels for an itinerary group">
      <div className="grid gap-5 md:grid-cols-2">
        <div className="flex flex-col gap-2 md:col-span-2">
          <Label htmlFor="groupFirstDayId">City group</Label>
          <select id="groupFirstDayId" name="groupFirstDayId" value={selected} required onChange={event => { setSelected(event.target.value); setClientErrors({}); }} aria-invalid={error("groupFirstDayId") ? true : undefined} aria-describedby={error("groupFirstDayId") ? "groupFirstDayId-error" : undefined} className="h-10 w-full rounded-base border-2 border-border bg-secondary-background px-3 text-sm focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring">
            <option value="">Choose a city group</option>
            {groups.map(item => <option key={item.firstDay.id} value={item.firstDay.id}>{item.city.name} · Days {item.firstDay.dayNumber}-{item.lastDay.dayNumber}</option>)}
          </select>
          {error("groupFirstDayId") && <p id="groupFirstDayId-error" role="alert" className="text-sm font-heading text-main">{error("groupFirstDayId")}</p>}
        </div>
        <div className="rounded-base border-2 border-border bg-background p-3">
          <p className="text-sm font-heading">Check-in</p>
          <p>{dates ? <time dateTime={dates.checkIn}>{formatAirportDate(dates.checkIn, "UTC")}</time> : "Choose a group"}</p>
        </div>
        <div className="rounded-base border-2 border-border bg-background p-3">
          <p className="text-sm font-heading">Check-out</p>
          <p>{dates ? <time dateTime={dates.checkOut}>{formatAirportDate(dates.checkOut, "UTC")}</time> : "Choose a group"}</p>
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor="guests">Guests</Label>
          <Input id="guests" name="guests" type="text" inputMode="numeric" value={guests} onChange={event => setGuests(event.target.value)} aria-invalid={error("guests") ? true : undefined} aria-describedby={error("guests") ? "guests-error" : undefined} />
          {error("guests") && <p id="guests-error" role="alert" className="text-sm font-heading text-main">{error("guests")}</p>}
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor="rooms">Rooms</Label>
          <Input id="rooms" name="rooms" type="text" inputMode="numeric" value={rooms} onChange={event => setRooms(event.target.value)} aria-invalid={error("rooms") ? true : undefined} aria-describedby={error("rooms") ? "rooms-error" : undefined} />
          {error("rooms") && <p id="rooms-error" role="alert" className="text-sm font-heading text-main">{error("rooms")}</p>}
        </div>
      </div>
      <Button type="submit" disabled={!groups.length}>Search available hotels</Button>
    </form>
  );
}
