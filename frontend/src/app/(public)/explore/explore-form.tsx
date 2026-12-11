"use client";

import Link from "next/link";

import { FormField } from "@/components/forms";
import { CountryPicker, CityPicker } from "@/components/reference-data";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { FieldErrors } from "@/lib/api";
import { useState } from "react";

import { explorePath, type ExploreValues } from "./explore-data";

/** errors: the backend's 400 field errors for the last search, shown under each filter (GEN-02). */
export function ExploreForm({ values, errors }: { values: ExploreValues; errors?: FieldErrors }) {
  const [country, setCountry] = useState(values.country);
  const [city, setCity] = useState(values.city);

  function changeCountry(value: string) {
    setCountry(value);
    setCity("");
  }

  return (
    <form method="get" action="/explore" className="flex flex-col gap-5 rounded-base border-2 border-border bg-secondary-background p-5 shadow-shadow" aria-label="Search public itineraries">
      <div className="grid gap-5 md:grid-cols-2">
        <FormField name="keyword" label="Search" errors={errors} id="keyword" className="md:col-span-2">
          {(props) => <Input {...props} defaultValue={values.keyword} placeholder="Title, country or city" />}
        </FormField>
        <CountryPicker label="Country" name="country" value={country} onChange={changeCountry} error={errors?.country} />
        <CityPicker label="City" name="city" country={country || undefined} value={city} onChange={setCity} error={errors?.city} />
        <FormField name="minDays" label="Minimum trip duration (days)" errors={errors} id="minDays">
          {(props) => <Input {...props} type="number" min={1} max={60} inputMode="numeric" defaultValue={values.minDays} />}
        </FormField>
        <FormField name="maxDays" label="Maximum trip duration (days)" errors={errors} id="maxDays">
          {(props) => <Input {...props} type="number" min={1} max={60} inputMode="numeric" defaultValue={values.maxDays} />}
        </FormField>
      </div>
      <div className="flex flex-wrap gap-3">
        <Button type="submit">Search itineraries</Button>
        <Link href={explorePath({ keyword: "", country: "", city: "", minDays: "", maxDays: "" })} className={buttonVariants({ variant: "secondary" })}>Reset filters</Link>
      </div>
    </form>
  );
}
