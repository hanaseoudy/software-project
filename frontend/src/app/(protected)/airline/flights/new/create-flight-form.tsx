"use client";

// FLT-12 (FLT-03, FLT-04, FLT-02, GEN-06): the airline moderator creates a flight, then
// adds its cabins. Two kinds of call, as the task says:
//   1. POST /api/flights                 { flightNumber, departureAirport, arrivalAirport,
//                                           departureTime, arrivalTime }
//   2. POST /api/flights/:id/cabins      once per cabin { cabinClass, totalSeats, price,
//                                           freeBags, maxBagWeightKg }
// Airports come from the predefined list (GET /api/airports, GEN-12). Each time is typed
// in that airport's own local time and the backend stores it in UTC (FLT-03, GEN-06).
// If the flight is created but a cabin call fails, the flight is kept: the form locks the
// flight part and only the cabins that are still missing can be sent again, so a retry
// never creates the flight twice. Client checks mirror the backend (UX only, GEN-13); the
// backend's errors are shown next to the field they belong to (GEN-02).

import Link from "next/link";
import { useState, type FormEvent } from "react";

import { Spinner, useToast } from "@/components/feedback";
import { FormField } from "@/components/forms";
import { AirportPicker, type Airport } from "@/components/reference-data";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { apiFetch, isApiError, type FieldErrors } from "@/lib/api";

import { localToUtcMs } from "./local-time";

export const CABIN_CLASSES = [
  { value: "ECONOMY", label: "Economy" },
  { value: "PREMIUM_ECONOMY", label: "Premium Economy" },
  { value: "BUSINESS", label: "Business" },
  { value: "FIRST", label: "First" },
] as const;

export type CabinClass = (typeof CABIN_CLASSES)[number]["value"];

export interface CabinValues {
  enabled: boolean;
  totalSeats: string;
  price: string;
  freeBags: string;
  maxBagWeightKg: string;
}

export interface FlightValues {
  flightNumber: string;
  departureAirport: string;
  arrivalAirport: string;
  departureTime: string;
  arrivalTime: string;
}

export type CabinsValues = Record<CabinClass, CabinValues>;

export const FLIGHT_NUMBER_PATTERN = /^[A-Z0-9]{2,6}$/;
const WHOLE = /^\d+$/;
const PRICE = /^\d+(\.\d{1,2})?$/;
const WEIGHT = /^\d+(\.\d{1,2})?$/;

const EMPTY_FLIGHT: FlightValues = {
  flightNumber: "",
  departureAirport: "",
  arrivalAirport: "",
  departureTime: "",
  arrivalTime: "",
};

const EMPTY_CABIN: CabinValues = { enabled: false, totalSeats: "", price: "", freeBags: "", maxBagWeightKg: "" };

function emptyCabins(): CabinsValues {
  return {
    ECONOMY: { ...EMPTY_CABIN },
    PREMIUM_ECONOMY: { ...EMPTY_CABIN },
    BUSINESS: { ...EMPTY_CABIN },
    FIRST: { ...EMPTY_CABIN },
  };
}

interface FlightResponse {
  id?: string;
  _id?: string;
  flightNumber: string;
}

/** The key under which a cabin's field error is shown. */
export function cabinKey(cabin: CabinClass, field: keyof Omit<CabinValues, "enabled">): string {
  return `cabins.${cabin}.${field}`;
}

/** The checks CreateFlightsDto and the flight service also make, before anything is sent. */
export function validateFlight(
  values: FlightValues,
  airports: { departure?: Airport; arrival?: Airport },
  now: number = Date.now(),
): FieldErrors {
  const errors: FieldErrors = {};
  const number = values.flightNumber.trim().toUpperCase();
  if (!number) errors.flightNumber = ["Enter the flight number, for example MS777."];
  else if (!FLIGHT_NUMBER_PATTERN.test(number)) {
    errors.flightNumber = ["Use 2 to 6 letters or digits, for example MS777."];
  }

  if (!values.departureAirport) errors.departureAirport = ["Choose the departure airport."];
  if (!values.arrivalAirport) errors.arrivalAirport = ["Choose the arrival airport."];
  if (values.departureAirport && values.departureAirport === values.arrivalAirport) {
    errors.arrivalAirport = ["The departure and arrival airports must be different."];
  }

  if (!values.departureTime) errors.departureTime = ["Choose the departure date and time."];
  if (!values.arrivalTime) errors.arrivalTime = ["Choose the arrival date and time."];

  const departureUtc =
    values.departureTime && airports.departure ? localToUtcMs(values.departureTime, airports.departure.timezone) : null;
  const arrivalUtc =
    values.arrivalTime && airports.arrival ? localToUtcMs(values.arrivalTime, airports.arrival.timezone) : null;
  if (values.departureTime && airports.departure && departureUtc === null) {
    errors.departureTime = ["This is not a real date and time."];
  }
  if (values.arrivalTime && airports.arrival && arrivalUtc === null) {
    errors.arrivalTime = ["This is not a real date and time."];
  }
  if (!errors.departureTime && departureUtc !== null && departureUtc < now) {
    errors.departureTime = ["The departure cannot be in the past."];
  }
  if (!errors.arrivalTime && departureUtc !== null && arrivalUtc !== null && arrivalUtc <= departureUtc) {
    errors.arrivalTime = ["The arrival must be after the departure (compared in UTC)."];
  }
  return errors;
}

/** Checks the cabins that are switched on; at least one is needed to sell seats. */
export function validateCabins(cabins: CabinsValues, skip: ReadonlySet<CabinClass> = new Set()): FieldErrors {
  const errors: FieldErrors = {};
  for (const { value } of CABIN_CLASSES) {
    const cabin = cabins[value];
    if (!cabin.enabled || skip.has(value)) continue;
    const seats = cabin.totalSeats.trim();
    if (!seats) errors[cabinKey(value, "totalSeats")] = ["Enter the number of seats."];
    else if (!WHOLE.test(seats) || Number(seats) < 1) {
      errors[cabinKey(value, "totalSeats")] = ["Seats must be a whole number of at least 1."];
    }
    const price = cabin.price.trim();
    if (!price) errors[cabinKey(value, "price")] = ["Enter the price."];
    else if (!PRICE.test(price) || Number(price) <= 0) {
      errors[cabinKey(value, "price")] = ["The price must be more than 0 (at most 2 decimals)."];
    }
    const bags = cabin.freeBags.trim();
    if (!bags) errors[cabinKey(value, "freeBags")] = ["Enter the free bags (0 if none)."];
    else if (!WHOLE.test(bags)) errors[cabinKey(value, "freeBags")] = ["Free bags must be a whole number, 0 or more."];
    const weight = cabin.maxBagWeightKg.trim();
    if (!weight) errors[cabinKey(value, "maxBagWeightKg")] = ["Enter the maximum weight per bag."];
    else if (!WEIGHT.test(weight) || Number(weight) <= 0) {
      errors[cabinKey(value, "maxBagWeightKg")] = ["The weight must be more than 0 kg."];
    }
  }
  return errors;
}

/** The POST /api/flights body. */
export function toFlightBody(values: FlightValues) {
  return {
    flightNumber: values.flightNumber.trim().toUpperCase(),
    departureAirport: values.departureAirport,
    arrivalAirport: values.arrivalAirport,
    departureTime: values.departureTime,
    arrivalTime: values.arrivalTime,
  };
}

/** The POST /api/flights/:id/cabins body of one cabin. */
export function toCabinBody(cabin: CabinClass, values: CabinValues) {
  return {
    cabinClass: cabin,
    totalSeats: Number(values.totalSeats),
    price: Number(values.price),
    freeBags: Number(values.freeBags),
    maxBagWeightKg: Number(values.maxBagWeightKg),
  };
}

/** Which field of the flight an error message from the backend belongs to (FLT-03). */
function flightFieldFor(error: { status: number; message: string }): string | null {
  const text = error.message.toLowerCase();
  // 409 on creating a flight is only the duplicate flight number on that date (FLT-03).
  if (error.status === 409) return "flightNumber";
  if (text.includes("cannot be the same")) return "arrivalAirport";
  if (text.includes("arrival time")) return "arrivalTime";
  if (text.includes("in the past") || text.includes("departure time")) return "departureTime";
  return null;
}

function mapCabinErrors(cabin: CabinClass, fieldErrors: FieldErrors): FieldErrors {
  const mapped: FieldErrors = {};
  for (const [field, messages] of Object.entries(fieldErrors)) mapped[`cabins.${cabin}.${field}`] = messages;
  return mapped;
}

function zoneNote(airport: Airport | undefined) {
  return airport ? `Local time at ${airport.iataCode} (${airport.timezone}).` : "Choose the airport first; this is its local time.";
}

export function CreateFlightForm() {
  const toast = useToast();
  const [values, setValues] = useState<FlightValues>(EMPTY_FLIGHT);
  const [departure, setDeparture] = useState<Airport | undefined>();
  const [arrival, setArrival] = useState<Airport | undefined>();
  const [cabins, setCabins] = useState<CabinsValues>(emptyCabins);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [created, setCreated] = useState<{ id: string; flightNumber: string } | null>(null);
  const [added, setAdded] = useState<ReadonlySet<CabinClass>>(new Set());
  const [round, setRound] = useState(0);

  const flightLocked = created !== null;
  const allAdded = created !== null && CABIN_CLASSES.every(({ value }) => !cabins[value].enabled || added.has(value));
  const finished = created !== null && allAdded;

  function setFlight(key: keyof FlightValues, value: string) {
    setValues((current) => ({ ...current, [key]: value }));
  }

  function setCabin(cabin: CabinClass, patch: Partial<CabinValues>) {
    setCabins((current) => ({ ...current, [cabin]: { ...current[cabin], ...patch } }));
  }

  function startAnother() {
    setValues(EMPTY_FLIGHT);
    setDeparture(undefined);
    setArrival(undefined);
    setCabins(emptyCabins());
    setErrors({});
    setFormError(null);
    setCreated(null);
    setAdded(new Set());
    setRound((n) => n + 1);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);

    const clientErrors: FieldErrors = {
      ...(flightLocked ? {} : validateFlight(values, { departure, arrival })),
      ...validateCabins(cabins, added),
    };
    const anyCabin = CABIN_CLASSES.some(({ value }) => cabins[value].enabled);
    if (!anyCabin) clientErrors.cabins = ["Add at least one cabin so passengers can book seats."];
    setErrors(clientErrors);
    if (Object.keys(clientErrors).length > 0) return;

    setSaving(true);
    try {
      let flight = created;
      if (!flight) {
        let result: FlightResponse;
        try {
          result = await apiFetch<FlightResponse>("/flights", { method: "POST", json: toFlightBody(values) });
        } catch (error) {
          if (isApiError(error)) {
            if (Object.keys(error.fieldErrors).length > 0) {
              setErrors(error.fieldErrors);
              return;
            }
            const field = flightFieldFor(error);
            if (field) {
              setErrors({ [field]: [error.message] });
              return;
            }
            setFormError(error.message);
            return;
          }
          setFormError("We couldn't create the flight. Please try again.");
          return;
        }
        const id = result.id ?? result._id;
        if (!id) {
          setFormError("The flight was created but the answer had no id. Open your airline page to check it.");
          return;
        }
        flight = { id, flightNumber: result.flightNumber };
        setCreated(flight);
      }

      const done = new Set(added);
      for (const { value, label } of CABIN_CLASSES) {
        if (!cabins[value].enabled || done.has(value)) continue;
        try {
          await apiFetch(`/flights/${encodeURIComponent(flight.id)}/cabins`, {
            method: "POST",
            json: toCabinBody(value, cabins[value]),
          });
          done.add(value);
          setAdded(new Set(done));
        } catch (error) {
          if (isApiError(error) && Object.keys(error.fieldErrors).length > 0) {
            setErrors(mapCabinErrors(value, error.fieldErrors));
          }
          setFormError(
            `Flight ${flight.flightNumber} was created, but the ${label} cabin could not be added: ${
              isApiError(error) ? error.message : "please try again"
            }. Fix it and press "Add the remaining cabins".`,
          );
          return;
        }
      }
      toast.success(`Flight ${flight.flightNumber} created`);
    } finally {
      setSaving(false);
    }
  }

  if (finished && created) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="font-display text-xl">Flight {created.flightNumber} is created</CardTitle>
          <CardDescription>
            It is Scheduled with {added.size} {added.size === 1 ? "cabin" : "cabins"}. Passengers can now find it in the flight search.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-3">
          <Button type="button" onClick={startAnother}>
            Create another flight
          </Button>
          <Link href="/airline" className={buttonVariants({ variant: "secondary" })}>
            Back to my flights
          </Link>
        </CardContent>
      </Card>
    );
  }

  const partial = created !== null;

  return (
    <form key={round} noValidate onSubmit={handleSubmit} className="flex flex-col gap-6" aria-busy={saving || undefined}>
      <Card>
        <CardHeader>
          <CardTitle className="font-display text-xl">Flight details</CardTitle>
          <CardDescription>
            Each time is the local time at its own airport. The system stores it in UTC.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-6 sm:grid-cols-2">
          <FormField name="flightNumber" label="Flight number" required errors={errors} hint="2 to 6 letters or digits, for example MS777.">
            {(props) => (
              <Input
                {...props}
                value={values.flightNumber}
                maxLength={6}
                autoComplete="off"
                disabled={saving || flightLocked}
                onChange={(event) => setFlight("flightNumber", event.target.value.toUpperCase())}
              />
            )}
          </FormField>
          <div className="hidden sm:block" aria-hidden="true" />
          <AirportPicker
            label="Departure airport"
            name="departureAirport"
            required
            value={values.departureAirport}
            error={errors.departureAirport}
            disabled={saving || flightLocked}
            onChange={(value, airport) => {
              setFlight("departureAirport", value);
              setDeparture(airport);
            }}
          />
          <AirportPicker
            label="Arrival airport"
            name="arrivalAirport"
            required
            value={values.arrivalAirport}
            error={errors.arrivalAirport}
            disabled={saving || flightLocked}
            onChange={(value, airport) => {
              setFlight("arrivalAirport", value);
              setArrival(airport);
            }}
          />
          <FormField name="departureTime" label="Departure date and time" required errors={errors} hint={zoneNote(departure)}>
            {(props) => (
              <Input
                {...props}
                type="datetime-local"
                value={values.departureTime}
                disabled={saving || flightLocked}
                onChange={(event) => setFlight("departureTime", event.target.value)}
              />
            )}
          </FormField>
          <FormField name="arrivalTime" label="Arrival date and time" required errors={errors} hint={zoneNote(arrival)}>
            {(props) => (
              <Input
                {...props}
                type="datetime-local"
                value={values.arrivalTime}
                disabled={saving || flightLocked}
                onChange={(event) => setFlight("arrivalTime", event.target.value)}
              />
            )}
          </FormField>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="font-display text-xl">Cabins</CardTitle>
          <CardDescription>
            Switch on each cabin this flight has. Each cabin can be used once. Prices are in USD.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-6">
          {errors.cabins && (
            <p role="alert" className="text-sm font-heading text-main">
              {errors.cabins[0]}
            </p>
          )}
          {CABIN_CLASSES.map(({ value, label }) => {
            const cabin = cabins[value];
            const isAdded = added.has(value);
            const field = (key: keyof Omit<CabinValues, "enabled">) => ({
              value: cabin[key],
              disabled: saving || isAdded,
              onChange: (event: React.ChangeEvent<HTMLInputElement>) => setCabin(value, { [key]: event.target.value }),
            });
            return (
              <fieldset key={value} className="flex flex-col gap-4 rounded-base border-2 border-border p-4">
                <legend className="px-2 font-heading">{label}</legend>
                <label className="flex items-center gap-3">
                  <input
                    type="checkbox"
                    className="size-5 accent-main"
                    checked={cabin.enabled}
                    disabled={saving || isAdded}
                    onChange={(event) => setCabin(value, { enabled: event.target.checked })}
                  />
                  <span>{isAdded ? `${label} cabin added` : `This flight has a ${label} cabin`}</span>
                </label>
                {cabin.enabled && (
                  <div className="grid gap-4 sm:grid-cols-2">
                    <FormField name={cabinKey(value, "totalSeats")} label="Seats" required errors={errors}>
                      {(props) => <Input {...props} {...field("totalSeats")} type="number" inputMode="numeric" min={1} step={1} />}
                    </FormField>
                    <FormField name={cabinKey(value, "price")} label="Price (USD)" required errors={errors}>
                      {(props) => <Input {...props} {...field("price")} type="number" inputMode="decimal" min={0.01} step={0.01} />}
                    </FormField>
                    <FormField name={cabinKey(value, "freeBags")} label="Free bags" required errors={errors} hint="0 if none are free.">
                      {(props) => <Input {...props} {...field("freeBags")} type="number" inputMode="numeric" min={0} step={1} />}
                    </FormField>
                    <FormField name={cabinKey(value, "maxBagWeightKg")} label="Maximum kg per bag" required errors={errors}>
                      {(props) => <Input {...props} {...field("maxBagWeightKg")} type="number" inputMode="decimal" min={0.01} step={0.01} />}
                    </FormField>
                  </div>
                )}
              </fieldset>
            );
          })}
        </CardContent>
      </Card>

      {formError && (
        <p role="alert" className="text-sm font-heading text-main">
          {formError}
        </p>
      )}

      <div className="flex flex-wrap gap-3">
        <Button type="submit" disabled={saving}>
          {saving && <Spinner />}
          {partial ? "Add the remaining cabins" : "Create flight"}
        </Button>
        <Link href="/airline" className={buttonVariants({ variant: "secondary" })}>
          {partial ? "Back to my flights" : "Cancel"}
        </Link>
      </div>
    </form>
  );
}
