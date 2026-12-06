"use client";

// FLT-17 (FLT-28, optional): the seat step of the booking form, right after the seats are held
// (POST /api/flight-bookings) and before the checkout summary (FLT-4).
//   PATCH /api/flight-bookings/:id/seat  { passengers: [{ passengerId, seatNumber }] }
// The backend accepts it only for the user's own active hold, needs one seat for every adult and
// child (infants sit on an adult's lap and get none), and answers 409 if a seat is already taken
// on the flight. One seat number per passenger is used on every flight of the booking.
// The backend has no seat map, so the user types the seat number (row + letter, e.g. 12A); a
// taken seat is reported by the backend. Choosing seats is optional: "Skip" goes straight on.
// The passenger ids come from the hold response (the summary endpoint does not return them).

import { useState, type FormEvent } from "react";

import { Spinner, useToast } from "@/components/feedback";
import { FormField } from "@/components/forms";
import { HoldCountdown } from "@/components/payments/hold-countdown";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { apiFetch, isApiError, type FieldErrors } from "@/lib/api";

/** A passenger of the held booking (from the POST /api/flight-bookings response). */
export interface HeldPassenger {
  _id: string;
  firstName: string;
  lastName: string;
  type: string;
}

/** The backend's seat number rule (SelectFlightSeatsDto): a row from 1 and an upper-case letter. */
export const SEAT_PATTERN = /^[1-9]\d*[A-Z]$/;

const takesSeat = (passenger: HeldPassenger) => passenger.type !== "INFANT";

/** One message per seated passenger (keys "seat.<passenger index>"). */
export function validateSeats(passengers: HeldPassenger[], seats: Record<string, string>): FieldErrors {
  const errors: FieldErrors = {};
  const used = new Map<string, number>();
  passengers.forEach((passenger, index) => {
    if (!takesSeat(passenger)) return;
    const seat = (seats[passenger._id] ?? "").trim().toUpperCase();
    const key = `seat.${index}`;
    if (!seat) errors[key] = ["Enter a seat, for example 12A."];
    else if (!SEAT_PATTERN.test(seat)) errors[key] = ["Use a row number and a letter, for example 12A."];
    else if (used.has(seat)) errors[key] = [`${seat} is already chosen for another passenger.`];
    else used.set(seat, index);
  });
  return errors;
}

/** The PATCH body: every adult and child, in booking order. */
export function toSeatBody(passengers: HeldPassenger[], seats: Record<string, string>) {
  return {
    passengers: passengers
      .filter(takesSeat)
      .map((passenger) => ({ passengerId: passenger._id, seatNumber: (seats[passenger._id] ?? "").trim().toUpperCase() })),
  };
}

export function SeatSelection({
  bookingId,
  passengers,
  holdExpiresAt,
  roundTrip,
  searchHref,
  onContinue,
}: {
  bookingId: string;
  passengers: HeldPassenger[];
  holdExpiresAt?: string | null;
  roundTrip: boolean;
  searchHref: string;
  /** Goes on to the checkout summary. */
  onContinue: () => void;
}) {
  const toast = useToast();
  const [seats, setSeats] = useState<Record<string, string>>({});
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [expired, setExpired] = useState(false);

  // Backend field errors use the index in the request ("passengers.<i>.seatNumber"), which counts
  // only the seated passengers; map them back to the passenger's place in the form.
  const seatedIndexes = passengers.map((passenger, index) => (takesSeat(passenger) ? index : -1)).filter((i) => i >= 0);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);
    const clientErrors = validateSeats(passengers, seats);
    setErrors(clientErrors);
    if (Object.keys(clientErrors).length > 0) return;

    setSaving(true);
    try {
      await apiFetch(`/flight-bookings/${encodeURIComponent(bookingId)}/seat`, {
        method: "PATCH",
        json: toSeatBody(passengers, seats),
      });
      toast.success("Seats saved");
      onContinue();
    } catch (error) {
      if (isApiError(error) && Object.keys(error.fieldErrors).length > 0) {
        const mapped: FieldErrors = {};
        const other: string[] = [];
        for (const [key, messages] of Object.entries(error.fieldErrors)) {
          const match = /^passengers\.(\d+)\./.exec(key);
          const index = match ? seatedIndexes[Number(match[1])] : undefined;
          if (index !== undefined) mapped[`seat.${index}`] = messages;
          else other.push(...messages);
        }
        setErrors(mapped);
        setFormError(other.length > 0 ? other.join(" ") : "Please fix the highlighted seats.");
      } else {
        // e.g. 409 "One or more selected seats are already occupied", or the hold has ended.
        setFormError(isApiError(error) ? error.message : "We couldn't save your seats. Please try again.");
      }
      setSaving(false);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="font-display text-xl">Choose your seats (optional)</CardTitle>
        <CardDescription>
          Your seats are held. You can choose a seat for each adult and child, or skip this step.
          {roundTrip && " The same seat number is used on both flights."}
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-6">
        {holdExpiresAt && (
          <HoldCountdown
            holdExpiresAt={holdExpiresAt}
            bookingType="flight"
            searchHref={searchHref}
            onExpire={() => setExpired(true)}
          />
        )}
        {!expired && (
          <form noValidate onSubmit={handleSubmit} className="flex flex-col gap-4" aria-busy={saving || undefined}>
            <ul className="flex flex-col gap-4">
              {passengers.map((passenger, index) => {
                const name = `${passenger.firstName} ${passenger.lastName}`;
                return (
                  <li key={passenger._id} className="flex flex-col gap-2">
                    {takesSeat(passenger) ? (
                      <FormField
                        name={`seat.${index}`}
                        label={`Seat for ${name}`}
                        errors={errors}
                        hint="Row number and letter, for example 12A"
                      >
                        {(props) => (
                          <Input
                            {...props}
                            value={seats[passenger._id] ?? ""}
                            maxLength={4}
                            autoComplete="off"
                            disabled={saving}
                            className="max-w-32 uppercase"
                            onChange={(event) =>
                              setSeats((current) => ({ ...current, [passenger._id]: event.target.value.toUpperCase() }))
                            }
                          />
                        )}
                      </FormField>
                    ) : (
                      <p className="text-sm">
                        <span className="font-heading">{name}</span>: infants sit on an adult&apos;s lap, so no seat is
                        needed.
                      </p>
                    )}
                  </li>
                );
              })}
            </ul>

            {formError && (
              <p role="alert" className="font-heading text-main">
                {formError}
              </p>
            )}

            <div className="flex flex-col gap-3 sm:flex-row">
              <Button type="submit" disabled={saving}>
                {saving && <Spinner />}
                Save seats and continue
              </Button>
              <Button type="button" variant="secondary" disabled={saving} onClick={onContinue}>
                Skip, continue without seats
              </Button>
            </div>
          </form>
        )}
      </CardContent>
    </Card>
  );
}
