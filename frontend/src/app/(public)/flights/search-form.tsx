"use client";

// FLT-1 (FLT-11, FLT-12 a/c, FLT-15): the flight search form. It checks the rules first, then
// puts the search in the URL (/flights?…); the page reads the URL and asks the backend on the
// server. Errors the backend returns for that URL arrive as `initialErrors` (GEN-02).
// Airports come only from the predefined list (GEN-12 <AirportPicker />, IATA codes).

import { ChevronDown, Search } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition, type FormEvent } from "react";

import { Spinner } from "@/components/feedback";
import { FormField, type FormFieldControlProps } from "@/components/forms";
import { AirportPicker } from "@/components/reference-data";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { FieldErrors } from "@/lib/api";
import { cn } from "@/lib/utils";

import {
  CABIN_CLASSES,
  SORT_OPTIONS,
  resultsHref,
  todayLocal,
  validateSearch,
  type FlightSearchValues,
} from "./search-params";

interface Props {
  initialValues: FlightSearchValues;
  initialErrors?: FieldErrors;
}

const selectClass = (invalid: boolean) =>
  cn(
    "h-10 w-full appearance-none rounded-base border-2 bg-secondary-background py-2 pr-9 pl-3 text-sm font-base text-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:cursor-not-allowed disabled:opacity-50",
    invalid ? "border-main" : "border-border",
  );

export function FlightSearchForm({ initialValues, initialErrors = {} }: Props) {
  const router = useRouter();
  const [values, setValues] = useState<FlightSearchValues>(initialValues);
  const [roundTrip, setRoundTrip] = useState(initialValues.returnDate !== "");
  const [errors, setErrors] = useState<FieldErrors>(initialErrors);
  const [pending, startTransition] = useTransition();

  const set = (key: keyof FlightSearchValues) => (value: string) => setValues((v) => ({ ...v, [key]: value }));
  const input = (key: keyof FlightSearchValues) => ({
    value: values[key],
    disabled: pending,
    onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => set(key)(event.target.value),
  });

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const search = roundTrip ? values : { ...values, returnDate: "" };
    const clientErrors = validateSearch(search, roundTrip);
    setErrors(clientErrors);
    if (Object.keys(clientErrors).length > 0) return;
    // A new search starts again from the first page, with nothing chosen yet.
    startTransition(() => router.push(resultsHref(search)));
  }

  const select = (key: "cabinClass" | "sort", props: FormFieldControlProps, options: React.ReactNode) => (
    <div className="relative">
      <select {...props} {...input(key)} className={selectClass(Boolean(props["aria-invalid"]))}>
        {options}
      </select>
      <ChevronDown aria-hidden="true" className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2" />
    </div>
  );

  return (
    <form
      noValidate
      onSubmit={handleSubmit}
      aria-label="Search flights"
      aria-busy={pending || undefined}
      className="flex flex-col gap-6 rounded-base border-2 border-border bg-background p-4 shadow-shadow sm:p-6"
    >
      <fieldset className="flex flex-wrap gap-x-6 gap-y-2">
        <legend className="mb-2 font-heading">Trip</legend>
        {[
          { value: false, label: "One way" },
          { value: true, label: "Round trip" },
        ].map((option) => (
          <label key={option.label} className="flex items-center gap-2">
            <input
              type="radio"
              name="trip"
              className="size-4 accent-main"
              checked={roundTrip === option.value}
              disabled={pending}
              onChange={() => setRoundTrip(option.value)}
            />
            {option.label}
          </label>
        ))}
      </fieldset>

      <div className="grid gap-4 sm:grid-cols-2">
        <AirportPicker
          label="From"
          name="departureAirport"
          required
          value={values.departureAirport}
          disabled={pending}
          error={errors.departureAirport}
          onChange={set("departureAirport")}
        />
        <AirportPicker
          label="To"
          name="arrivalAirport"
          required
          value={values.arrivalAirport}
          disabled={pending}
          error={errors.arrivalAirport}
          onChange={set("arrivalAirport")}
        />
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <FormField
          name="departureDate"
          label="Departure date"
          required
          hint="The local date at the airport you fly from."
          errors={errors}
        >
          {(props) => <Input {...props} {...input("departureDate")} type="date" min={todayLocal()} />}
        </FormField>
        {roundTrip && (
          <FormField
            name="returnDate"
            label="Return date"
            required
            hint="The local date at the airport you fly back from."
            errors={errors}
          >
            {(props) => <Input {...props} {...input("returnDate")} type="date" min={values.departureDate || todayLocal()} />}
          </FormField>
        )}
      </div>

      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 font-heading">Passengers</legend>
        <div className="grid gap-4 sm:grid-cols-3">
          <FormField name="adults" label="Adults (12+)" required errors={errors}>
            {(props) => <Input {...props} {...input("adults")} type="number" inputMode="numeric" min={1} max={9} step={1} />}
          </FormField>
          <FormField name="children" label="Children (2–11)" errors={errors}>
            {(props) => <Input {...props} {...input("children")} type="number" inputMode="numeric" min={0} max={9} step={1} />}
          </FormField>
          <FormField name="infants" label="Infants (under 2)" hint="On an adult's lap; no seat." errors={errors}>
            {(props) => <Input {...props} {...input("infants")} type="number" inputMode="numeric" min={0} max={9} step={1} />}
          </FormField>
        </div>
      </fieldset>

      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 font-heading">Filter and sort (optional)</legend>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <FormField name="cabinClass" label="Cabin class" errors={errors}>
            {(props) =>
              select(
                "cabinClass",
                props,
                <>
                  <option value="">Any cabin</option>
                  {CABIN_CLASSES.map((cabin) => (
                    <option key={cabin.value} value={cabin.value}>
                      {cabin.label}
                    </option>
                  ))}
                </>,
              )
            }
          </FormField>
          <FormField name="minPrice" label="Min fare (USD)" errors={errors}>
            {(props) => <Input {...props} {...input("minPrice")} type="number" inputMode="decimal" min={0} step={0.01} />}
          </FormField>
          <FormField name="maxPrice" label="Max fare (USD)" errors={errors}>
            {(props) => <Input {...props} {...input("maxPrice")} type="number" inputMode="decimal" min={0} step={0.01} />}
          </FormField>
          <FormField name="sortBy" label="Sort by" errors={errors}>
            {(props) =>
              select(
                "sort",
                props,
                SORT_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                )),
              )
            }
          </FormField>
        </div>
        <p className="text-sm">The fare is the price of one seat for an adult or child. The price range includes both ends.</p>
      </fieldset>

      <div>
        <Button type="submit" disabled={pending}>
          {pending ? <Spinner /> : <Search aria-hidden="true" />}
          {pending ? "Searching…" : "Search flights"}
        </Button>
      </div>
    </form>
  );
}
