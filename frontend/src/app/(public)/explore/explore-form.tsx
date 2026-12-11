"use client";

import Link from "next/link";

import { CountryPicker, CityPicker } from "@/components/reference-data";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useState } from "react";

import { explorePath, type ExploreValues } from "./explore-data";

export function ExploreForm({ values }: { values: ExploreValues }) {
  const [country, setCountry] = useState(values.country);
  const [city, setCity] = useState(values.city);

  function changeCountry(value: string) {
    setCountry(value);
    setCity("");
  }

  return (
    <form method="get" action="/explore" className="flex flex-col gap-5 rounded-base border-2 border-border bg-secondary-background p-5 shadow-shadow" aria-label="Search public itineraries">
      <div className="grid gap-5 md:grid-cols-2">
        <div className="flex flex-col gap-2 md:col-span-2">
          <Label htmlFor="keyword">Search</Label>
          <Input id="keyword" name="keyword" defaultValue={values.keyword} placeholder="Title, country or city" />
        </div>
        <CountryPicker label="Country" name="country" value={country} onChange={changeCountry} />
        <CityPicker label="City" name="city" country={country || undefined} value={city} onChange={setCity} />
        <div className="flex flex-col gap-2">
          <Label htmlFor="minDays">Minimum trip duration (days)</Label>
          <Input id="minDays" name="minDays" type="number" min={1} max={60} inputMode="numeric" defaultValue={values.minDays} />
        </div>
        <div className="flex flex-col gap-2">
          <Label htmlFor="maxDays">Maximum trip duration (days)</Label>
          <Input id="maxDays" name="maxDays" type="number" min={1} max={60} inputMode="numeric" defaultValue={values.maxDays} />
        </div>
      </div>
      <div className="flex flex-wrap gap-3">
        <Button type="submit">Search itineraries</Button>
        <Link href={explorePath({ keyword: "", country: "", city: "", minDays: "", maxDays: "" })} className={buttonVariants({ variant: "secondary" })}>Reset filters</Link>
      </div>
    </form>
  );
}
