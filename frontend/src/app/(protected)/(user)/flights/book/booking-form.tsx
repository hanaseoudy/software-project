"use client";

// FLT-3 (FLT-19, FLT-12 b, FLT-22): enter each passenger (full name, date of birth, passport or
// ID number, optional extra bags up to the airline's maximum) and send them with
// POST /api/flight-bookings. The backend holds the seats atomically for 10 minutes as one
// Pending Payment booking, or holds nothing if the seats were taken meanwhile (409).
// Agreed decision: this submit is the "proceed to checkout" click, so on success the user goes
// to the checkout summary (FLT-4), which counts down from holdExpiresAt.
// FLT-17 (FLT-28, optional): when the hold response lists the passengers, the optional seat step
// (seat-selection.tsx) comes first; "Save seats and continue" or "Skip" then opens the summary.

import { Plus, Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";

import { Spinner } from "@/components/feedback";
import { FormField, type FormFieldControlProps } from "@/components/forms";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { apiFetch, isApiError, type FieldErrors } from "@/lib/api";
import { formatMoney } from "@/lib/format";
import { cn } from "@/lib/utils";

import {
  DOCUMENT_TYPES,
  PASSENGER_TYPES,
  baggageFees,
  baggageLimits,
  fareTotal,
  newPassenger,
  toHoldBody,
  validatePassengers,
  type BookingLeg,
  type PassengerInput,
} from "./booking-rules";
import { SeatSelection, type HeldPassenger } from "./seat-selection";

interface HeldBooking {
  _id?: string;
  id?: string;
  holdExpiresAt?: string | null;
  passengers?: HeldPassenger[];
}

export interface FlightBookingFormProps {
  legs: BookingLeg[];
  cabinClass: string;
  cabinName: string;
  initialPassengers: PassengerInput[];
  /** Back to the flight search (or the flight page) to choose again. */
  backHref: string;
}

const selectClass = (invalid: boolean) =>
  cn(
    "flex h-10 w-full rounded-base border-2 bg-secondary-background px-3 py-2 text-sm font-base text-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:cursor-not-allowed disabled:opacity-50",
    invalid ? "border-main" : "border-border",
  );

export function FlightBookingForm({ legs, cabinClass, cabinName, initialPassengers, backHref }: FlightBookingFormProps) {
  const router = useRouter();
  const [passengers, setPassengers] = useState<PassengerInput[]>(initialPassengers);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<{ message: string; taken: boolean } | null>(null);
  const [saving, setSaving] = useState(false);
  // FLT-17: the held booking, while the seat step is shown.
  const [seatStep, setSeatStep] = useState<{ bookingId: string; booking: HeldBooking } | null>(null);

  const limits = baggageLimits(legs);
  const fares = fareTotal(legs, passengers);
  const bagsFee = baggageFees(legs, passengers);
  const total = Math.round((fares + bagsFee) * 100) / 100;

  function update(index: number, change: Partial<PassengerInput>) {
    setPassengers((list) => list.map((p, i) => (i === index ? { ...p, ...change } : p)));
  }

  function setExtraBagCount(index: number, value: number) {
    setPassengers((list) =>
      list.map((p, i) => {
        if (i !== index) return p;
        const bags = p.extraBags.slice(0, value);
        while (bags.length < value) bags.push("");
        return { ...p, extraBags: bags };
      }),
    );
  }

  function remove(index: number) {
    setPassengers((list) => list.filter((_, i) => i !== index));
    setErrors({});
  }

  function openSummary(bookingId: string) {
    router.push(`/checkout/flight/${encodeURIComponent(bookingId)}/summary`);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);
    const clientErrors = validatePassengers(passengers, legs);
    setErrors(clientErrors);
    if (Object.keys(clientErrors).length > 0) return;

    setSaving(true);
    try {
      const held = await apiFetch<HeldBooking>("/flight-bookings", { method: "POST", json: toHoldBody(legs, cabinClass, passengers) });
      const bookingId = held?._id ?? held?.id;
      if (!bookingId) {
        setFormError({ message: "Your seats may be held, but we couldn't open the checkout. Check your flight bookings.", taken: false });
        setSaving(false);
        return;
      }
      const seated = held.passengers?.filter((p) => p?._id && p.type !== "INFANT") ?? [];
      if (seated.length > 0) {
        setSeatStep({ bookingId, booking: held });
        setSaving(false);
        return;
      }
      openSummary(bookingId);
    } catch (error) {
      if (isApiError(error) && Object.keys(error.fieldErrors).length > 0) {
        // GEN-02: DTO errors use the same "passengers.<i>.<field>" keys as this form.
        setErrors(error.fieldErrors);
        setFormError({ message: "Please fix the highlighted fields.", taken: false });
      } else if (isApiError(error) && error.status === 409) {
        setFormError({ message: `${error.message}. Nothing was held. Choose another flight or cabin and try again.`, taken: true });
      } else {
        setFormError({
          message: isApiError(error) ? error.message : "We couldn't hold your seats. Please try again.",
          taken: isApiError(error) && error.status === 404,
        });
      }
      setSaving(false);
    }
  }

  const control = (index: number, field: keyof Omit<PassengerInput, "extraBags">) => ({
    value: passengers[index][field],
    disabled: saving,
    onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => update(index, { [field]: event.target.value }),
  });

  const bookingError = errors.passengers;

  if (seatStep) {
    return (
      <SeatSelection
        bookingId={seatStep.bookingId}
        passengers={seatStep.booking.passengers ?? []}
        holdExpiresAt={seatStep.booking.holdExpiresAt}
        roundTrip={legs.length > 1}
        searchHref={backHref}
        onContinue={() => openSummary(seatStep.bookingId)}
      />
    );
  }

  return (
    <form noValidate onSubmit={handleSubmit} className="flex flex-col gap-6" aria-busy={saving || undefined}>
      <section aria-labelledby="passengers-heading" className="flex flex-col gap-4" aria-describedby={bookingError ? "passengers-error" : undefined}>
        <div className="flex flex-col gap-1">
          <h2 id="passengers-heading" className="font-display text-2xl text-main">
            Passengers
          </h2>
          <p className="text-sm">
            Enter each name, date of birth and document number exactly as on the passport or ID. Adults are 12 or older,
            children 2 to 11, and infants under 2 on the day of the flight. Infants sit on an adult&apos;s lap and pay
            10% of the fare.
          </p>
        </div>
        {bookingError && (
          <ul id="passengers-error" role="alert" className="flex flex-col gap-1 text-sm font-heading text-main">
            {bookingError.map((message) => (
              <li key={message}>{message}</li>
            ))}
          </ul>
        )}

        {passengers.map((passenger, index) => {
          const n = index + 1;
          const key = (field: string) => `passengers.${index}.${field}`;
          return (
            <Card key={index}>
              <CardContent className="pt-6">
                <fieldset className="flex flex-col gap-4">
                  <legend className="sr-only">Passenger {n}</legend>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="font-heading text-lg" aria-hidden="true">
                      Passenger {n}
                    </h3>
                    {passengers.length > 1 && (
                      <Button type="button" variant="neutral" size="sm" disabled={saving} onClick={() => remove(index)}>
                        <Trash2 aria-hidden="true" /> Remove passenger {n}
                      </Button>
                    )}
                  </div>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <FormField name={key("type")} label={`Passenger ${n} type`} required errors={errors}>
                      {(props: FormFieldControlProps) => (
                        <select {...props} {...control(index, "type")} className={selectClass(Boolean(props["aria-invalid"]))}>
                          {PASSENGER_TYPES.map((type) => (
                            <option key={type.value} value={type.value}>
                              {type.label}
                            </option>
                          ))}
                        </select>
                      )}
                    </FormField>
                    <FormField name={key("dateOfBirth")} label={`Passenger ${n} date of birth`} required errors={errors}>
                      {(props) => <Input {...props} {...control(index, "dateOfBirth")} type="date" autoComplete="off" />}
                    </FormField>
                    <FormField name={key("firstName")} label={`Passenger ${n} first name`} required errors={errors}>
                      {(props) => <Input {...props} {...control(index, "firstName")} autoComplete="off" />}
                    </FormField>
                    <FormField name={key("lastName")} label={`Passenger ${n} last name`} required errors={errors}>
                      {(props) => <Input {...props} {...control(index, "lastName")} autoComplete="off" />}
                    </FormField>
                    <FormField name={key("documentType")} label={`Passenger ${n} document`} required errors={errors}>
                      {(props) => (
                        <select {...props} {...control(index, "documentType")} className={selectClass(Boolean(props["aria-invalid"]))}>
                          {DOCUMENT_TYPES.map((type) => (
                            <option key={type.value} value={type.value}>
                              {type.label}
                            </option>
                          ))}
                        </select>
                      )}
                    </FormField>
                    <FormField name={key("documentNumber")} label={`Passenger ${n} passport or ID number`} required errors={errors}>
                      {(props) => <Input {...props} {...control(index, "documentNumber")} autoComplete="off" />}
                    </FormField>
                  </div>

                  <div className="flex flex-col gap-3 rounded-base border-2 border-border bg-secondary-background p-3">
                    {limits.maxExtraBags > 0 ? (
                      <>
                        <FormField
                          name={key("extraBags")}
                          label={`Passenger ${n} extra bags`}
                          hint={`Up to ${limits.maxExtraBags}, ${formatMoney(limits.pricePerExtraBag, "USD")} each for the whole trip, at most ${limits.maxBagWeightKg} kg each.`}
                          errors={errors}
                          className="sm:max-w-xs"
                        >
                          {(props) => (
                            <select
                              {...props}
                              value={passenger.extraBags.length}
                              disabled={saving}
                              onChange={(event) => setExtraBagCount(index, Number(event.target.value))}
                              className={selectClass(Boolean(props["aria-invalid"]))}
                            >
                              {Array.from({ length: limits.maxExtraBags + 1 }, (_, bags) => (
                                <option key={bags} value={bags}>
                                  {bags}
                                </option>
                              ))}
                            </select>
                          )}
                        </FormField>
                        {passenger.extraBags.length > 0 && (
                          <div className="grid gap-4 sm:grid-cols-3">
                            {passenger.extraBags.map((weight, b) => (
                              <FormField key={b} name={key(`extraBags.${b}`)} label={`Passenger ${n} extra bag ${b + 1} weight (kg)`} required errors={errors}>
                                {(props) => (
                                  <Input
                                    {...props}
                                    type="number"
                                    inputMode="decimal"
                                    min={0.1}
                                    max={limits.maxBagWeightKg}
                                    step={0.1}
                                    value={weight}
                                    disabled={saving}
                                    onChange={(event) =>
                                      update(index, { extraBags: passenger.extraBags.map((w, j) => (j === b ? event.target.value : w)) })
                                    }
                                  />
                                )}
                              </FormField>
                            ))}
                          </div>
                        )}
                      </>
                    ) : (
                      <p className="text-sm">The airline does not sell extra bags on this trip.</p>
                    )}
                  </div>
                </fieldset>
              </CardContent>
            </Card>
          );
        })}

        <Button
          type="button"
          variant="secondary"
          className="self-start"
          disabled={saving}
          onClick={() => setPassengers((list) => [...list, newPassenger("ADULT")])}
        >
          <Plus aria-hidden="true" /> Add a passenger
        </Button>
      </section>

      <Card>
        <CardHeader>
          <CardTitle className="font-display text-xl">Price</CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          <dl className="flex flex-col gap-1 text-sm">
            <div className="flex justify-between gap-4">
              <dt>
                {cabinName} fares ({passengers.length} {passengers.length === 1 ? "passenger" : "passengers"}, {legs.length}{" "}
                {legs.length === 1 ? "flight" : "flights"})
              </dt>
              <dd className="whitespace-nowrap tabular-nums">{formatMoney(fares, "USD")}</dd>
            </div>
            <div className="flex justify-between gap-4">
              <dt>Extra baggage</dt>
              <dd className="whitespace-nowrap tabular-nums">{formatMoney(bagsFee, "USD")}</dd>
            </div>
          </dl>
          <p className="flex justify-between gap-4 border-t-2 border-border pt-3 font-heading">
            <span>Total</span>
            <span data-testid="booking-total" className="tabular-nums">
              {formatMoney(total, "USD")}
            </span>
          </p>
          <p className="text-sm">
            When you continue, the seats are held for you for 10 minutes while you check the summary, accept the
            airline&apos;s policies and pay. The summary shows the final total.
          </p>
        </CardContent>
      </Card>

      {formError && (
        <div role="alert" className="flex flex-col gap-2 rounded-base border-2 border-border bg-secondary-background p-4">
          <p className="font-heading text-main">{formError.message}</p>
          {formError.taken && (
            <Link href={backHref} className="self-start text-sm underline">
              Choose another flight
            </Link>
          )}
        </div>
      )}

      <div className="flex flex-wrap gap-3">
        <Button type="submit" disabled={saving}>
          {saving && <Spinner />}
          Continue to checkout
        </Button>
        <Link href={backHref} className={buttonVariants({ variant: "secondary" })}>
          Back to flights
        </Link>
      </div>
    </form>
  );
}
