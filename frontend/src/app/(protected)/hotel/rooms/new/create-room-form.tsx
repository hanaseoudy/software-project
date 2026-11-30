"use client";

// HTL-12 (HTL-03, HTL-04): the hotel moderator creates a room, then adds the date
// ranges when it can be booked. Two calls, as the task says:
//   1. POST /api/hotels/:hotelId/rooms
//   2. POST /api/hotels/:hotelId/rooms/:roomId/availability (once per range)
// The hotel is the moderator's own (providerId); the backend checks that too.
// Client checks mirror CreateRoomDto / CreateRoomAvailabilityDto (UX only, GEN-13);
// the backend's field errors are shown next to each field (GEN-02).

import Link from "next/link";
import { useState, type FormEvent } from "react";

import { useCurrentUser } from "@/components/auth";
import { ErrorState, LoadingState, Spinner, useToast } from "@/components/feedback";
import { FormField } from "@/components/forms";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { apiFetch, isApiError, type FieldErrors } from "@/lib/api";
import { formatMoney } from "@/lib/format";

export const TEXT_MAX_LENGTH = 50;
export const BEDS_MAX = 50;
export const OCCUPANCY_MAX = 100;

export interface RoomValues {
  roomNumber: string;
  type: string;
  beds: string;
  maxOccupancy: string;
  pricePerNight: string;
}

export interface CreatedRoom {
  id: string;
  hotelId: string;
  roomNumber: string;
  type: string;
  beds: number;
  maxOccupancy: number;
  pricePerNight: number;
  currency: string;
}

export interface AvailabilityRange {
  id: string;
  startDate: string;
  endDate: string;
}

const EMPTY_ROOM: RoomValues = { roomNumber: "", type: "", beds: "", maxOccupancy: "", pricePerNight: "" };

const WHOLE = /^\d+$/;
const PRICE = /^\d+(\.\d{1,2})?$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

function wholeNumberError(raw: string, label: string, max: number): string[] | undefined {
  const value = raw.trim();
  if (!value) return [`Enter the ${label.toLowerCase()}.`];
  if (!WHOLE.test(value)) return [`${label} must be a whole number.`];
  const n = Number(value);
  if (n < 1) return [`${label} must be at least 1.`];
  if (n > max) return [`${label} can be at most ${max}.`];
  return undefined;
}

/** The checks CreateRoomDto also makes, so the moderator sees them before sending. */
export function validateRoom(values: RoomValues): FieldErrors {
  const errors: FieldErrors = {};
  const roomNumber = values.roomNumber.trim();
  if (!roomNumber) errors.roomNumber = ["Enter the room number or name."];
  else if (roomNumber.length > TEXT_MAX_LENGTH) errors.roomNumber = [`Use at most ${TEXT_MAX_LENGTH} characters.`];
  const type = values.type.trim();
  if (!type) errors.type = ["Enter the room type, for example Double."];
  else if (type.length > TEXT_MAX_LENGTH) errors.type = [`Use at most ${TEXT_MAX_LENGTH} characters.`];
  const beds = wholeNumberError(values.beds, "Beds", BEDS_MAX);
  if (beds) errors.beds = beds;
  const occupancy = wholeNumberError(values.maxOccupancy, "Maximum guests", OCCUPANCY_MAX);
  if (occupancy) errors.maxOccupancy = occupancy;
  const price = values.pricePerNight.trim();
  if (!price) errors.pricePerNight = ["Enter the price per night."];
  else if (!PRICE.test(price)) errors.pricePerNight = ["Enter a price such as 120 or 120.50 (at most 2 decimals)."];
  else if (Number(price) <= 0) errors.pricePerNight = ["The price per night must be more than 0."];
  return errors;
}

/** The POST /api/hotels/:id/rooms body. */
export function toCreateRoomBody(values: RoomValues) {
  return {
    roomNumber: values.roomNumber.trim(),
    type: values.type.trim(),
    beds: Number(values.beds),
    maxOccupancy: Number(values.maxOccupancy),
    pricePerNight: Number(values.pricePerNight),
  };
}

/**
 * Checks one bookable range: both days given, end on or after start (both days are
 * included, as in the backend) and no overlap with the ranges already added.
 */
export function validateRange(startDate: string, endDate: string, existing: AvailabilityRange[]): FieldErrors {
  const errors: FieldErrors = {};
  if (!DAY.test(startDate)) errors.startDate = ["Choose the first bookable day."];
  if (!DAY.test(endDate)) errors.endDate = ["Choose the last bookable day."];
  if (errors.startDate || errors.endDate) return errors;
  if (endDate < startDate) return { endDate: ["The last day must be on or after the first day."] };
  const clash = existing.find((range) => range.startDate <= endDate && range.endDate >= startDate);
  if (clash) {
    return { startDate: [`These dates overlap the range ${clash.startDate} to ${clash.endDate}.`] };
  }
  return errors;
}

function errorMessage(error: unknown, fallback: string) {
  return isApiError(error) ? error.message : fallback;
}

export function CreateRoomForm() {
  const { user, status } = useCurrentUser();
  const [room, setRoom] = useState<CreatedRoom | null>(null);
  const [round, setRound] = useState(0);

  if (status === "loading") return <LoadingState label="Loading your hotel" />;
  const hotelId = user?.providerType === "hotel" ? user.providerId : null;
  if (!hotelId) {
    return (
      <ErrorState
        title="No hotel is linked to your account"
        backHref="/hotel"
        message="Ask an admin to link your moderator account to a hotel, then try again."
      />
    );
  }

  if (room) {
    return (
      <AvailabilityStep
        hotelId={hotelId}
        room={room}
        onAnotherRoom={() => {
          setRoom(null);
          setRound((n) => n + 1);
        }}
      />
    );
  }
  return <RoomStep key={round} hotelId={hotelId} onCreated={setRoom} />;
}

function RoomStep({ hotelId, onCreated }: { hotelId: string; onCreated: (room: CreatedRoom) => void }) {
  const toast = useToast();
  const [values, setValues] = useState<RoomValues>(EMPTY_ROOM);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  function set(key: keyof RoomValues, value: string) {
    setValues((current) => ({ ...current, [key]: value }));
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);
    const clientErrors = validateRoom(values);
    setErrors(clientErrors);
    if (Object.keys(clientErrors).length > 0) return;

    setSaving(true);
    try {
      const room = await apiFetch<CreatedRoom>(`/hotels/${encodeURIComponent(hotelId)}/rooms`, {
        method: "POST",
        json: toCreateRoomBody(values),
      });
      toast.success(`Room ${room.roomNumber} created`);
      onCreated(room);
    } catch (error) {
      if (isApiError(error) && Object.keys(error.fieldErrors).length > 0) {
        setErrors(error.fieldErrors);
      } else if (isApiError(error) && error.status === 409) {
        // HTL-03: the room number is unique in the hotel.
        setErrors({ roomNumber: [error.message] });
      } else {
        setFormError(errorMessage(error, "We couldn't create the room. Please try again."));
      }
    } finally {
      setSaving(false);
    }
  }

  const field = (key: keyof RoomValues) => ({
    value: values[key],
    disabled: saving,
    onChange: (event: React.ChangeEvent<HTMLInputElement>) => set(key, event.target.value),
  });

  return (
    <Card>
      <CardHeader>
        <CardTitle className="font-display text-xl">Step 1 of 2: room details</CardTitle>
        <CardDescription>Each room is booked on its own. The room number must be unique in your hotel.</CardDescription>
      </CardHeader>
      <CardContent>
        <form noValidate onSubmit={handleSubmit} className="flex flex-col gap-6" aria-busy={saving || undefined}>
          <div className="grid gap-6 sm:grid-cols-2">
            <FormField name="roomNumber" label="Room number or name" required errors={errors} hint="For example A101.">
              {(props) => <Input {...props} {...field("roomNumber")} maxLength={TEXT_MAX_LENGTH} autoComplete="off" />}
            </FormField>
            <FormField name="type" label="Room type" required errors={errors} hint="For example Single, Double or Suite.">
              {(props) => <Input {...props} {...field("type")} maxLength={TEXT_MAX_LENGTH} autoComplete="off" />}
            </FormField>
            <FormField name="beds" label="Beds" required errors={errors}>
              {(props) => <Input {...props} {...field("beds")} type="number" inputMode="numeric" min={1} max={BEDS_MAX} step={1} />}
            </FormField>
            <FormField name="maxOccupancy" label="Maximum guests" required errors={errors} hint="Adults and children together.">
              {(props) => (
                <Input {...props} {...field("maxOccupancy")} type="number" inputMode="numeric" min={1} max={OCCUPANCY_MAX} step={1} />
              )}
            </FormField>
            <FormField name="pricePerNight" label="Price per night (USD)" required errors={errors}>
              {(props) => <Input {...props} {...field("pricePerNight")} type="number" inputMode="decimal" min={0.01} step={0.01} />}
            </FormField>
          </div>

          {formError && (
            <p role="alert" className="text-sm font-heading text-primary">
              {formError}
            </p>
          )}

          <div className="flex flex-wrap gap-3">
            <Button type="submit" disabled={saving}>
              {saving && <Spinner />}
              Create room
            </Button>
            <Link href="/hotel" className={buttonVariants({ variant: "secondary" })}>
              Cancel
            </Link>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}

function AvailabilityStep({ hotelId, room, onAnotherRoom }: { hotelId: string; room: CreatedRoom; onAnotherRoom: () => void }) {
  const toast = useToast();
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [ranges, setRanges] = useState<AvailabilityRange[]>([]);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function handleAdd(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);
    const clientErrors = validateRange(startDate, endDate, ranges);
    setErrors(clientErrors);
    if (Object.keys(clientErrors).length > 0) return;

    setSaving(true);
    try {
      const range = await apiFetch<AvailabilityRange>(
        `/hotels/${encodeURIComponent(hotelId)}/rooms/${encodeURIComponent(room.id)}/availability`,
        { method: "POST", json: { startDate, endDate } },
      );
      setRanges((current) => [...current, range].sort((a, b) => a.startDate.localeCompare(b.startDate)));
      setStartDate("");
      setEndDate("");
      toast.success("Bookable dates added");
    } catch (error) {
      if (isApiError(error) && Object.keys(error.fieldErrors).length > 0) {
        setErrors(error.fieldErrors);
      } else if (isApiError(error) && error.status === 409) {
        // HTL-04: ranges of one room must not overlap.
        setErrors({ startDate: [error.message] });
      } else {
        setFormError(errorMessage(error, "We couldn't add these dates. Please try again."));
      }
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <Card className="bg-secondary-background" role="status">
        <CardHeader>
          <CardTitle className="font-display text-xl">Room {room.roomNumber} was created</CardTitle>
        </CardHeader>
        <CardContent>
          <p>
            {room.type} · {room.beds} {room.beds === 1 ? "bed" : "beds"} · up to {room.maxOccupancy}{" "}
            {room.maxOccupancy === 1 ? "guest" : "guests"} · {formatMoney(room.pricePerNight, room.currency)} per night
          </p>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="font-display text-xl">Step 2 of 2: bookable dates</CardTitle>
          <CardDescription>
            Guests can book the room only on these dates. Both days are included, and ranges must not overlap.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-6">
          <form noValidate onSubmit={handleAdd} className="flex flex-col gap-6" aria-busy={saving || undefined}>
            <div className="grid gap-6 sm:grid-cols-2">
              <FormField name="startDate" label="First day" required errors={errors}>
                {(props) => (
                  <Input {...props} type="date" value={startDate} disabled={saving} onChange={(e) => setStartDate(e.target.value)} />
                )}
              </FormField>
              <FormField name="endDate" label="Last day" required errors={errors}>
                {(props) => (
                  <Input
                    {...props}
                    type="date"
                    value={endDate}
                    min={startDate || undefined}
                    disabled={saving}
                    onChange={(e) => setEndDate(e.target.value)}
                  />
                )}
              </FormField>
            </div>
            {formError && (
              <p role="alert" className="text-sm font-heading text-primary">
                {formError}
              </p>
            )}
            <div>
              <Button type="submit" variant="secondary" disabled={saving}>
                {saving && <Spinner />}
                Add these dates
              </Button>
            </div>
          </form>

          <section aria-labelledby="ranges-heading" className="flex flex-col gap-3">
            <h2 id="ranges-heading" className="font-display text-lg">
              Bookable dates added
            </h2>
            {ranges.length === 0 ? (
              <p className="text-sm">No dates yet. Until you add some, guests can&apos;t book this room.</p>
            ) : (
              <ul className="flex flex-col gap-2">
                {ranges.map((range) => (
                  <li key={range.id} className="rounded-base border-2 border-border bg-secondary-background px-3 py-2 text-sm">
                    {range.startDate} to {range.endDate}
                  </li>
                ))}
              </ul>
            )}
          </section>

          <div className="flex flex-wrap gap-3">
            <Link href={`/hotel/rooms/${encodeURIComponent(room.id)}`} className={buttonVariants()}>
              Done: view this room
            </Link>
            <Button type="button" variant="secondary" onClick={onAnotherRoom}>
              Create another room
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
