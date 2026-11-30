"use client";

// FLT-13 (FLT-05, FLT-06, FLT-30): the airline moderator edits one of their own flights.
//   GET   /api/flights/:id                  the flight, its airports and its cabins
//   PATCH /api/flights/:id                  { departureAirport?, arrivalAirport?, departureTime?, arrivalTime? }
//                                            airport-local times (GEN-06); a changed airport is sent with its time
//   PATCH /api/flights/:id/cabins/:cabinId  { price?, totalSeats? }
//   POST  /api/flights/:id/cancel           { confirm: true }  after the confirm dialog (GEN-03)
// Only Scheduled flights are editable (FLT-30). The airports can be changed while the flight has
// no booking (FLT-05); the backend answers 409 once there is one and that message is shown. The
// backend stays the authority (GEN-13): it checks the owner, seats below booked + held (409) and
// the schedule; its errors are shown next to the field (GEN-02).

import Link from "next/link";
import { useCallback, useEffect, useState, type FormEvent } from "react";

import { ConfirmDialog } from "@/components/dialogs";
import { ErrorState, LoadingState, Spinner, useToast } from "@/components/feedback";
import { FormField } from "@/components/forms";
import { AirportPicker } from "@/components/reference-data";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { apiFetch, isApiError, type FieldErrors } from "@/lib/api";
import { formatMoney } from "@/lib/format";

import { localToUtcMs } from "../new/local-time";

interface FlightAirport {
  iataCode: string;
  name?: string;
  city?: string;
  timezone: string;
}

export interface FlightCabin {
  cabinId: string;
  cabinClass: string;
  totalSeats: number;
  seatsRemaining: number;
  price: number;
  currency?: string;
}

export interface FlightDetails {
  _id?: string;
  id?: string;
  flightNumber: string;
  status: "SCHEDULED" | "CANCELLED" | "DEPARTED";
  departureAirport: FlightAirport;
  arrivalAirport: FlightAirport;
  departureLocalTime: string;
  arrivalLocalTime: string;
  cabins: FlightCabin[];
}

const CABIN_LABELS: Record<string, string> = {
  ECONOMY: "Economy",
  PREMIUM_ECONOMY: "Premium Economy",
  BUSINESS: "Business",
  FIRST: "First",
};
const WHOLE = /^\d+$/;
const PRICE = /^\d+(\.\d{1,2})?$/;

/** "2026-12-05T10:00:00" -> "2026-12-05T10:00" for the datetime-local field. */
export function toInputTime(local: string): string {
  return local.slice(0, 16);
}

export interface TimesValues {
  departureAirport: string;
  arrivalAirport: string;
  departureTime: string;
  arrivalTime: string;
}

export interface Zones {
  departure: string;
  arrival: string;
}

/**
 * FLT-03 / FLT-05: real times, arrival after departure (in UTC), different airports. The "departure
 * in the past" check runs only when the departure (or its airport) was changed, so a moderator can
 * still change the arrival of a flight whose departure is close (UX only; the backend decides).
 */
export function validateTimes(values: TimesValues, flight: FlightDetails, zones: Zones, now = Date.now()): FieldErrors {
  const errors: FieldErrors = {};
  const dep = localToUtcMs(values.departureTime, zones.departure);
  const arr = localToUtcMs(values.arrivalTime, zones.arrival);
  if (values.departureAirport === values.arrivalAirport) {
    errors.arrivalAirport = ["Departure and arrival airport cannot be the same."];
  }
  if (!values.departureTime) errors.departureTime = ["Enter the departure date and time."];
  else if (dep === null) errors.departureTime = ["Enter a valid departure date and time."];
  if (!values.arrivalTime) errors.arrivalTime = ["Enter the arrival date and time."];
  else if (arr === null) errors.arrivalTime = ["Enter a valid arrival date and time."];
  if (dep === null || arr === null) return errors;
  const departureChanged =
    values.departureTime !== toInputTime(flight.departureLocalTime) ||
    values.departureAirport !== flight.departureAirport.iataCode;
  if (departureChanged && dep <= now) errors.departureTime = ["The departure time cannot be in the past."];
  if (arr <= dep) errors.arrivalTime = ["The arrival must be after the departure (compared in UTC)."];
  return errors;
}

/**
 * Only what changed is sent. The backend needs the time again when an airport changes, because the
 * local time depends on the airport's zone, so a changed airport is sent together with its time.
 */
export function toTimesBody(values: TimesValues, flight: FlightDetails) {
  const body: Partial<TimesValues> = {};
  const depAirportChanged = values.departureAirport !== flight.departureAirport.iataCode;
  const arrAirportChanged = values.arrivalAirport !== flight.arrivalAirport.iataCode;
  if (depAirportChanged) body.departureAirport = values.departureAirport;
  if (arrAirportChanged) body.arrivalAirport = values.arrivalAirport;
  if (depAirportChanged || values.departureTime !== toInputTime(flight.departureLocalTime)) {
    body.departureTime = values.departureTime;
  }
  if (arrAirportChanged || values.arrivalTime !== toInputTime(flight.arrivalLocalTime)) {
    body.arrivalTime = values.arrivalTime;
  }
  return body;
}

export interface CabinEdit {
  price: string;
  totalSeats: string;
}

/** FLT-04 / FLT-05: price > 0; seats a whole number > 0 and not below the seats booked or held. */
export function validateCabinEdit(values: CabinEdit, cabin: FlightCabin): FieldErrors {
  const errors: FieldErrors = {};
  const price = values.price.trim();
  if (!price) errors.price = ["Enter the price."];
  else if (!PRICE.test(price) || Number(price) <= 0) errors.price = ["The price must be greater than 0, with at most 2 decimals."];
  const seats = values.totalSeats.trim();
  const taken = cabin.totalSeats - cabin.seatsRemaining; // booked + held
  if (!seats) errors.totalSeats = ["Enter the number of seats."];
  else if (!WHOLE.test(seats) || Number(seats) < 1) errors.totalSeats = ["Use a whole number of 1 or more."];
  else if (Number(seats) < taken) {
    errors.totalSeats = [`${taken} seats are already booked or held, so the seats cannot go below ${taken}.`];
  }
  return errors;
}

export function toCabinBody(values: CabinEdit, cabin: FlightCabin) {
  const body: { price?: number; totalSeats?: number } = {};
  if (Number(values.price) !== cabin.price) body.price = Number(values.price.trim());
  if (Number(values.totalSeats) !== cabin.totalSeats) body.totalSeats = Number(values.totalSeats.trim());
  return body;
}

export function EditFlight({ flightId }: { flightId: string }) {
  const [flight, setFlight] = useState<FlightDetails | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [attempt, setAttempt] = useState(0);

  // After a save the flight is fetched again WITHOUT clearing it, so what the moderator typed in the
  // other forms is kept (GEN-14). The loading state is only for the first load.
  const reload = useCallback(() => {
    setError(null);
    setAttempt((n) => n + 1);
  }, []);

  useEffect(() => {
    let cancelled = false;
    apiFetch<FlightDetails>(`/flights/${encodeURIComponent(flightId)}`)
      .then((result) => !cancelled && setFlight(result))
      .catch((cause) => !cancelled && setError(cause ?? new Error("failed")));
    return () => {
      cancelled = true;
    };
  }, [flightId, attempt]);

  if (error && !flight) return <ErrorState error={error} onRetry={reload} backHref="/airline" />;
  if (!flight) return <LoadingState label="Loading the flight" />;

  const scheduled = flight.status === "SCHEDULED";
  return (
    <>
      <div className="flex flex-col gap-2">
        <h1 className="text-3xl sm:text-4xl">Flight {flight.flightNumber}</h1>
        <p className="flex flex-wrap items-center gap-2">
          {flight.departureAirport.iataCode} to {flight.arrivalAirport.iataCode}
          <Badge>{flight.status.charAt(0) + flight.status.slice(1).toLowerCase()}</Badge>
        </p>
      </div>

      {error !== null && (
        <p role="alert" className="text-sm font-heading text-main">
          The page could not refresh the flight. What you see may be out of date.{" "}
          <button type="button" className="underline" onClick={reload}>
            Try again
          </button>
        </p>
      )}

      {!scheduled && (
        <Card role="status">
          <CardHeader>
            <CardTitle className="font-display text-xl">This flight cannot be edited</CardTitle>
            <CardDescription>
              Only Scheduled flights can be edited or cancelled. This flight is{" "}
              {flight.status.toLowerCase()}.
            </CardDescription>
          </CardHeader>
        </Card>
      )}

      {scheduled && (
        <>
          <TimesCard key={`times-${flight.departureAirport.iataCode}-${flight.arrivalAirport.iataCode}-${flight.departureLocalTime}-${flight.arrivalLocalTime}`} flight={flight} flightId={flightId} onSaved={reload} />
          <CabinsCard flight={flight} flightId={flightId} onSaved={reload} />
          <CancelCard flight={flight} flightId={flightId} onCancelled={reload} />
        </>
      )}

      <div>
        <Link href="/airline" className={buttonVariants({ variant: "neutral" })}>
          Back to dashboard
        </Link>
      </div>
    </>
  );
}

function TimesCard({ flight, flightId, onSaved }: { flight: FlightDetails; flightId: string; onSaved: () => void }) {
  const toast = useToast();
  const [values, setValues] = useState<TimesValues>({
    departureAirport: flight.departureAirport.iataCode,
    arrivalAirport: flight.arrivalAirport.iataCode,
    departureTime: toInputTime(flight.departureLocalTime),
    arrivalTime: toInputTime(flight.arrivalLocalTime),
  });
  // The zone of each time is the zone of the airport chosen now (GEN-06).
  const [zones, setZones] = useState<Zones>({
    departure: flight.departureAirport.timezone,
    arrival: flight.arrivalAirport.timezone,
  });
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    setFormError(null);
    const clientErrors = validateTimes(values, flight, zones);
    setErrors(clientErrors);
    if (Object.keys(clientErrors).length > 0) return;
    const body = toTimesBody(values, flight);
    if (Object.keys(body).length === 0) {
      setFormError("Change an airport or a time first, there is nothing to save.");
      return;
    }
    setSaving(true);
    try {
      await apiFetch(`/flights/${encodeURIComponent(flightId)}`, { method: "PATCH", json: body });
      toast.success("Flight times saved. Passengers with confirmed bookings are notified.");
      onSaved();
    } catch (error) {
      if (isApiError(error) && Object.keys(error.fieldErrors).length > 0) setErrors(error.fieldErrors);
      else setFormError(isApiError(error) ? error.message : "We couldn't save the times. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="font-display text-xl">Times</CardTitle>
        <CardDescription>
          Each time is in its airport&apos;s local time. The airports can only be changed while the flight has no
          booking. Passengers with confirmed bookings are notified when a time changes.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form noValidate onSubmit={handleSubmit} className="flex flex-col gap-6" aria-busy={saving || undefined}>
          <div className="grid gap-6 sm:grid-cols-2">
            <AirportPicker
              label="Departure airport"
              name="departureAirport"
              required
              value={values.departureAirport}
              error={errors.departureAirport}
              disabled={saving}
              onChange={(value, airport) => {
                setValues((current) => ({ ...current, departureAirport: value }));
                if (airport?.timezone) setZones((current) => ({ ...current, departure: airport.timezone }));
              }}
            />
            <AirportPicker
              label="Arrival airport"
              name="arrivalAirport"
              required
              value={values.arrivalAirport}
              error={errors.arrivalAirport}
              disabled={saving}
              onChange={(value, airport) => {
                setValues((current) => ({ ...current, arrivalAirport: value }));
                if (airport?.timezone) setZones((current) => ({ ...current, arrival: airport.timezone }));
              }}
            />
            <FormField name="departureTime" label={`Departure (${values.departureAirport} time)`} required errors={errors}>
              {(props) => (
                <Input
                  {...props}
                  type="datetime-local"
                  value={values.departureTime}
                  disabled={saving}
                  onChange={(event) => setValues({ ...values, departureTime: event.target.value })}
                />
              )}
            </FormField>
            <FormField name="arrivalTime" label={`Arrival (${values.arrivalAirport} time)`} required errors={errors}>
              {(props) => (
                <Input
                  {...props}
                  type="datetime-local"
                  value={values.arrivalTime}
                  disabled={saving}
                  onChange={(event) => setValues({ ...values, arrivalTime: event.target.value })}
                />
              )}
            </FormField>
          </div>
          {formError && (
            <p role="alert" className="text-sm font-heading text-main">
              {formError}
            </p>
          )}
          <div>
            <Button type="submit" disabled={saving}>
              {saving && <Spinner />}
              Save times
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}

function CabinsCard({ flight, flightId, onSaved }: { flight: FlightDetails; flightId: string; onSaved: () => void }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="font-display text-xl">Cabins</CardTitle>
        <CardDescription>
          Price changes do not affect existing bookings. Seats cannot go below the seats already booked or held.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-8">
        {flight.cabins.length === 0 ? (
          <p className="text-sm">This flight has no cabins yet.</p>
        ) : (
          flight.cabins.map((cabin) => (
            <CabinForm
              key={`${cabin.cabinId}-${cabin.price}-${cabin.totalSeats}`}
              cabin={cabin}
              flightId={flightId}
              onSaved={onSaved}
            />
          ))
        )}
      </CardContent>
    </Card>
  );
}

function CabinForm({ cabin, flightId, onSaved }: { cabin: FlightCabin; flightId: string; onSaved: () => void }) {
  const toast = useToast();
  const label = CABIN_LABELS[cabin.cabinClass] ?? cabin.cabinClass;
  const [values, setValues] = useState<CabinEdit>({ price: String(cabin.price), totalSeats: String(cabin.totalSeats) });
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const taken = cabin.totalSeats - cabin.seatsRemaining;

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    setFormError(null);
    const clientErrors = validateCabinEdit(values, cabin);
    setErrors(clientErrors);
    if (Object.keys(clientErrors).length > 0) return;
    const body = toCabinBody(values, cabin);
    if (Object.keys(body).length === 0) {
      setFormError("Change the price or the seats first, there is nothing to save.");
      return;
    }
    setSaving(true);
    try {
      await apiFetch(`/flights/${encodeURIComponent(flightId)}/cabins/${encodeURIComponent(cabin.cabinId)}`, {
        method: "PATCH",
        json: body,
      });
      toast.success(`${label} cabin saved`);
      onSaved();
    } catch (error) {
      if (isApiError(error) && Object.keys(error.fieldErrors).length > 0) setErrors(error.fieldErrors);
      else setFormError(isApiError(error) ? error.message : "We couldn't save the cabin. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form
      noValidate
      onSubmit={handleSubmit}
      aria-label={`${label} cabin`}
      className="flex flex-col gap-4"
      aria-busy={saving || undefined}
    >
      <h2 className="font-display text-lg font-heading">{label}</h2>
      <p className="text-sm">
        Now {formatMoney(cabin.price, cabin.currency ?? "USD")}, {cabin.totalSeats} seats ({taken} booked or held,{" "}
        {cabin.seatsRemaining} left).
      </p>
      <div className="grid gap-6 sm:grid-cols-2">
        <FormField name="price" label={`${label} price (${cabin.currency ?? "USD"})`} required errors={errors}>
          {(props) => (
            <Input
              {...props}
              inputMode="decimal"
              value={values.price}
              disabled={saving}
              onChange={(event) => setValues({ ...values, price: event.target.value })}
            />
          )}
        </FormField>
        <FormField
          name="totalSeats"
          label={`${label} seats`}
          required
          errors={errors}
          hint={taken > 0 ? `At least ${taken} (already booked or held).` : undefined}
        >
          {(props) => (
            <Input
              {...props}
              inputMode="numeric"
              value={values.totalSeats}
              disabled={saving}
              onChange={(event) => setValues({ ...values, totalSeats: event.target.value })}
            />
          )}
        </FormField>
      </div>
      {formError && (
        <p role="alert" className="text-sm font-heading text-main">
          {formError}
        </p>
      )}
      <div>
        <Button type="submit" variant="secondary" disabled={saving}>
          {saving && <Spinner />}
          Save {label} cabin
        </Button>
      </div>
    </form>
  );
}

function CancelCard({ flight, flightId, onCancelled }: { flight: FlightDetails; flightId: string; onCancelled: () => void }) {
  const toast = useToast();
  return (
    <Card>
      <CardHeader>
        <CardTitle className="font-display text-xl">Cancel this flight</CardTitle>
        <CardDescription>
          The flight is hidden from search, its confirmed bookings are cancelled with a 100% refund, pending seat holds
          are released and the passengers are notified. This cannot be undone.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <ConfirmDialog
          trigger={<Button type="button">Cancel flight</Button>}
          title={`Cancel flight ${flight.flightNumber}?`}
          description="All confirmed bookings on this flight are cancelled and fully refunded, and the passengers are notified. This cannot be undone."
          confirmLabel="Yes, cancel the flight"
          dismissLabel="Keep the flight"
          pendingLabel="Cancelling the flight…"
          onConfirm={async () => {
            await apiFetch(`/flights/${encodeURIComponent(flightId)}/cancel`, { method: "POST", json: { confirm: true } });
            toast.success("Flight cancelled");
            onCancelled();
          }}
        />
      </CardContent>
    </Card>
  );
}
