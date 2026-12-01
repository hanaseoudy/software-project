"use client";

// HTL-1 (HTL-11, HTL-12): the hotel search form. It checks the rules first, then puts the
// search in the URL (/hotels?…); the page reads the URL and asks the backend on the server.
// Errors the backend returns for that URL arrive as `initialErrors` and show per field (GEN-02).

import { ChevronDown, Search } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition, type FormEvent } from "react";

import { Spinner } from "@/components/feedback";
import { FormField } from "@/components/forms";
import { CityPicker, CountryPicker } from "@/components/reference-data";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { FieldErrors } from "@/lib/api";
import { cn } from "@/lib/utils";

import { SORT_OPTIONS, searchQuery, todayLocal, validateSearch, type HotelSearchValues } from "./search-params";

interface Props {
  initialValues: HotelSearchValues;
  initialErrors?: FieldErrors;
}

const selectClass = (invalid: boolean) =>
  cn(
    "h-10 w-full appearance-none rounded-base border-2 bg-secondary-background py-2 pr-9 pl-3 text-sm font-base text-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:cursor-not-allowed disabled:opacity-50",
    invalid ? "border-main" : "border-border",
  );

export function HotelSearchForm({ initialValues, initialErrors = {} }: Props) {
  const router = useRouter();
  const [values, setValues] = useState<HotelSearchValues>(initialValues);
  const [errors, setErrors] = useState<FieldErrors>(initialErrors);
  const [pending, startTransition] = useTransition();

  const set = (key: keyof HotelSearchValues) => (value: string) => setValues((v) => ({ ...v, [key]: value }));
  const input = (key: keyof HotelSearchValues) => ({
    value: values[key],
    disabled: pending,
    onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => set(key)(event.target.value),
  });

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const clientErrors = validateSearch(values);
    setErrors(clientErrors);
    if (Object.keys(clientErrors).length > 0) return;
    // A new search starts again from page 1.
    startTransition(() => router.push(`/hotels?${searchQuery(values)}`));
  }

  const destinationError = errors.destination;

  return (
    <form
      noValidate
      onSubmit={handleSubmit}
      aria-label="Search hotels"
      aria-busy={pending || undefined}
      className="flex flex-col gap-6 rounded-base border-2 border-border bg-background p-4 shadow-shadow sm:p-6"
    >
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 font-heading">Where (a city, a country or both)</legend>
        <div className="grid gap-4 sm:grid-cols-2">
          <CountryPicker
            label="Country"
            valueKey="id"
            name="country"
            value={values.country}
            disabled={pending}
            error={errors.country}
            onChange={(country) => setValues((v) => ({ ...v, country, city: "" }))}
          />
          <CityPicker
            label="City"
            valueKey="id"
            name="city"
            country={values.country || undefined}
            value={values.city}
            disabled={pending}
            error={errors.city}
            onChange={set("city")}
          />
        </div>
        {destinationError && (
          <p role="alert" className="text-sm font-heading text-main">
            {destinationError.join(" ")}
          </p>
        )}
      </fieldset>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <FormField name="checkIn" label="Check-in" required errors={errors}>
          {(props) => <Input {...props} {...input("checkIn")} type="date" min={todayLocal()} />}
        </FormField>
        <FormField name="checkOut" label="Check-out" required errors={errors}>
          {(props) => <Input {...props} {...input("checkOut")} type="date" min={values.checkIn || todayLocal()} />}
        </FormField>
        <FormField name="guests" label="Guests" required errors={errors}>
          {(props) => <Input {...props} {...input("guests")} type="number" inputMode="numeric" min={1} step={1} />}
        </FormField>
        <FormField name="rooms" label="Rooms" required errors={errors}>
          {(props) => <Input {...props} {...input("rooms")} type="number" inputMode="numeric" min={1} step={1} />}
        </FormField>
      </div>

      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 font-heading">Filter and sort (optional)</legend>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <FormField name="minPrice" label="Min price per night (USD)" errors={errors}>
            {(props) => <Input {...props} {...input("minPrice")} type="number" inputMode="decimal" min={0} step={0.01} />}
          </FormField>
          <FormField name="maxPrice" label="Max price per night (USD)" errors={errors}>
            {(props) => <Input {...props} {...input("maxPrice")} type="number" inputMode="decimal" min={0} step={0.01} />}
          </FormField>
          <FormField name="minRating" label="Minimum rating" errors={errors}>
            {(props) => (
              <div className="relative">
                <select {...props} {...input("minRating")} className={selectClass(Boolean(props["aria-invalid"]))}>
                  <option value="">Any rating</option>
                  {[5, 4, 3, 2, 1].map((n) => (
                    <option key={n} value={String(n)}>
                      {n === 5 ? "5 only" : `${n} or more`}
                    </option>
                  ))}
                </select>
                <ChevronDown aria-hidden="true" className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2" />
              </div>
            )}
          </FormField>
          <FormField name="sortBy" label="Sort by" errors={errors}>
            {(props) => (
              <div className="relative">
                <select {...props} {...input("sort")} className={selectClass(Boolean(props["aria-invalid"]))}>
                  {SORT_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
                <ChevronDown aria-hidden="true" className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2" />
              </div>
            )}
          </FormField>
        </div>
        <p className="text-sm">Prices are per night for the cheapest free room. With a minimum rating, hotels with no reviews are left out.</p>
      </fieldset>

      <div>
        <Button type="submit" disabled={pending}>
          {pending ? <Spinner /> : <Search aria-hidden="true" />}
          {pending ? "Searching…" : "Search hotels"}
        </Button>
      </div>
    </form>
  );
}
