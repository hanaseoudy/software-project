"use client";

// FLT-17 (FLT-28, optional): the seat step of the booking form, right after the seats are held
// (POST /api/flight-bookings) and before the checkout summary (FLT-4).
//   GET   /api/flight-bookings/:id/seats  the passengers (ids, current seats), whether seats can be
//                                         chosen now, and the seats already taken on its flights
//   PATCH /api/flight-bookings/:id/seat   { passengers: [{ passengerId, seatNumber }] }
// The backend accepts the PATCH only for the user's own active hold, needs one seat for every adult
// and child (infants sit on an adult's lap and get none), and answers 409 if a seat was taken
// meanwhile (the list of taken seats is then loaded again). One seat number is used on every
// flight of the booking. The backend has no plane layout, so the user types the seat number
// (row + letter, e.g. 12A). Choosing seats is optional: "Skip" goes straight on.

import { useCallback, useEffect, useState, type FormEvent } from "react";

import { ErrorState, LoadingState, Spinner, useToast } from "@/components/feedback";
import { FormField } from "@/components/forms";
import { HoldCountdown } from "@/components/payments/hold-countdown";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { apiFetch, isApiError, type FieldErrors } from "@/lib/api";

/** One passenger of GET /api/flight-bookings/:id/seats. */
export interface SeatPassenger {
  passengerId: string;
  firstName: string;
  lastName: string;
  type: string;
  seatNumber: string | null;
}

/** GET /api/flight-bookings/:id/seats. */
export interface BookingSeats {
  bookingId: string;
  status: string;
  tripType: string;
  holdExpiresAt: string | null;
  canSelect: boolean;
  passengers: SeatPassenger[];
  occupiedSeats: string[];
}

/** The backend's seat number rule (SelectFlightSeatsDto): a row from 1 and an upper-case letter. */
export const SEAT_PATTERN = /^[1-9]\d*[A-Z]$/;

const takesSeat = (passenger: SeatPassenger) => passenger.type !== "INFANT";
const clean = (value: string | undefined) => (value ?? "").trim().toUpperCase();

/** One message per seated passenger (keys "seat.<passenger index>"). */
export function validateSeats(
  passengers: SeatPassenger[],
  seats: Record<string, string>,
  occupied: string[] = [],
): FieldErrors {
  const errors: FieldErrors = {};
  const taken = new Set(occupied);
  const used = new Set<string>();
  passengers.forEach((passenger, index) => {
    if (!takesSeat(passenger)) return;
    const seat = clean(seats[passenger.passengerId]);
    const key = `seat.${index}`;
    if (!seat) errors[key] = ["Enter a seat, for example 12A."];
    else if (!SEAT_PATTERN.test(seat)) errors[key] = ["Use a row number and a letter, for example 12A."];
    else if (taken.has(seat)) errors[key] = [`${seat} is already taken. Choose another seat.`];
    else if (used.has(seat)) errors[key] = [`${seat} is already chosen for another passenger.`];
    else used.add(seat);
  });
  return errors;
}

/** The PATCH body: every adult and child, in booking order. */
export function toSeatBody(passengers: SeatPassenger[], seats: Record<string, string>) {
  return {
    passengers: passengers
      .filter(takesSeat)
      .map((passenger) => ({ passengerId: passenger.passengerId, seatNumber: clean(seats[passenger.passengerId]) })),
  };
}

export function SeatSelection({
  bookingId,
  searchHref,
  onContinue,
}: {
  bookingId: string;
  searchHref: string;
  /** Goes on to the checkout summary. */
  onContinue: () => void;
}) {
  const path = `/flight-bookings/${encodeURIComponent(bookingId)}`;
  const [data, setData] = useState<BookingSeats | null>(null);
  const [loadError, setLoadError] = useState<unknown>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    apiFetch<BookingSeats>(`${path}/seats`)
      .then((result) => !cancelled && setData(result))
      .catch((cause) => !cancelled && setLoadError(cause ?? new Error("failed")));
    return () => {
      cancelled = true;
    };
  }, [path, attempt]);

  /** Loads the taken seats again (after a 409), keeping what the user typed. */
  const refresh = useCallback(async () => {
    try {
      const fresh = await apiFetch<BookingSeats>(`${path}/seats`);
      setData((current) => (current ? { ...current, occupiedSeats: fresh.occupiedSeats, canSelect: fresh.canSelect } : fresh));
    } catch {
      // The save error is already shown; the old list stays.
    }
  }, [path]);

  const skip = (
    <Button type="button" variant="secondary" onClick={onContinue}>
      Skip, continue without seats
    </Button>
  );

  if (loadError) {
    return (
      <div className="flex flex-col gap-3">
        <ErrorState
          title="We couldn't load the seats"
          error={loadError}
          hideBack
          onRetry={() => {
            setLoadError(null);
            setAttempt((n) => n + 1);
          }}
        />
        {skip}
      </div>
    );
  }
  if (!data) return <LoadingState label="Loading your seats" />;
  return <SeatForm data={data} path={path} searchHref={searchHref} onContinue={onContinue} onTaken={refresh} skip={skip} />;
}

function SeatForm({
  data,
  path,
  searchHref,
  onContinue,
  onTaken,
  skip,
}: {
  data: BookingSeats;
  path: string;
  searchHref: string;
  onContinue: () => void;
  onTaken: () => Promise<void>;
  skip: React.ReactNode;
}) {
  const toast = useToast();
  const { passengers, occupiedSeats } = data;
  const [seats, setSeats] = useState<Record<string, string>>(() =>
    Object.fromEntries(passengers.filter((p) => p.seatNumber).map((p) => [p.passengerId, p.seatNumber as string])),
  );
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [expired, setExpired] = useState(!data.canSelect);

  // Backend field errors use the index in the request ("passengers.<i>.seatNumber"), which counts
  // only the seated passengers; map them back to the passenger's place in the form.
  const seatedIndexes = passengers.map((passenger, index) => (takesSeat(passenger) ? index : -1)).filter((i) => i >= 0);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);
    const clientErrors = validateSeats(passengers, seats, occupiedSeats);
    setErrors(clientErrors);
    if (Object.keys(clientErrors).length > 0) return;

    setSaving(true);
    try {
      await apiFetch(`${path}/seat`, { method: "PATCH", json: toSeatBody(passengers, seats) });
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
        if (isApiError(error) && error.status === 409) await onTaken();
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
          {data.tripType === "ROUND_TRIP" && " The same seat number is used on both flights."}
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-6">
        {data.holdExpiresAt && data.canSelect && (
          <HoldCountdown
            holdExpiresAt={data.holdExpiresAt}
            bookingType="flight"
            searchHref={searchHref}
            onExpire={() => setExpired(true)}
          />
        )}
        {!data.canSelect && (
          <p role="status" className="text-sm">
            Seats can only be chosen while your seats are held and not yet paid. Continue to the summary.
          </p>
        )}
        {!expired && (
          <form noValidate onSubmit={handleSubmit} className="flex flex-col gap-4" aria-busy={saving || undefined}>
            <p className="text-sm">
              {occupiedSeats.length > 0
                ? `Already taken on your flight${data.tripType === "ROUND_TRIP" ? "s" : ""}: ${occupiedSeats.join(", ")}.`
                : "No seats are taken on your flight yet."}
            </p>
            <ul className="flex flex-col gap-4">
              {passengers.map((passenger, index) => {
                const name = `${passenger.firstName} ${passenger.lastName}`;
                return (
                  <li key={passenger.passengerId} className="flex flex-col gap-2">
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
                            value={seats[passenger.passengerId] ?? ""}
                            maxLength={4}
                            autoComplete="off"
                            disabled={saving}
                            className="max-w-32 uppercase"
                            onChange={(event) =>
                              setSeats((current) => ({
                                ...current,
                                [passenger.passengerId]: event.target.value.toUpperCase(),
                              }))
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
              {skip}
            </div>
          </form>
        )}
        {expired && data.canSelect === false && skip}
      </CardContent>
    </Card>
  );
}
