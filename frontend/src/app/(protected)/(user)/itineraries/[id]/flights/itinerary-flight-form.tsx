"use client";

import { useState, useTransition } from "react";
import { AirportPicker } from "@/components/reference-data/pickers";
import { Button } from "@/components/ui/button";
import { FormField } from "@/components/forms/form-field";
import { Input } from "@/components/ui/input";
import { itineraryResultsHref, type ItineraryFlightValues, itineraryValidation } from "./itinerary-flight-search";

/** defaultReturnDate: the itinerary's last day, filled in when the user switches to a round trip. */
type Props = { id: string; initial: ItineraryFlightValues; defaultReturnDate?: string; errors?: Record<string, string[]> };

export function ItineraryFlightForm({ id, initial, defaultReturnDate = "", errors: initialErrors = {} }: Props) {
  const [values, setValues] = useState(initial);
  const [errors, setErrors] = useState<Record<string, string[]>>(initialErrors);
  const [pending, startTransition] = useTransition();
  const set = (name: keyof ItineraryFlightValues, value: string) => setValues(current => ({ ...current, [name]: value }));
  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const next = itineraryValidation(values);
    setErrors(next);
    if (Object.keys(next).length) return;
    startTransition(() => { window.location.assign(itineraryResultsHref(id, values, { page: 1, returnPage: 1 })); });
  }
  return <form onSubmit={submit} className="flex flex-col gap-6" noValidate>
    <div className="grid gap-4 sm:grid-cols-2">
      <FormField name="departureAirport" label="Origin airport" errors={errors} required>
        {props => <AirportPicker {...props} label="Origin airport" value={values.departureAirport} onChange={value => { set("departureAirport", value); setErrors(current => ({ ...current, departureAirport: [] })); }} required />}
      </FormField>
      <div className="rounded-base border-2 border-border bg-secondary-background p-3 text-sm">
        <p className="font-heading">Destination</p><p>Any airport in the itinerary&apos;s first-day city. The backend selects the matching airports.</p>
      </div>
    </div>
    <fieldset className="flex flex-col gap-2"><legend className="font-heading">Trip type</legend><div className="flex flex-wrap gap-4">
      {([ ["ONE_WAY", "One way"], ["ROUND_TRIP", "Round trip"] ] as const).map(([value, label]) => <label key={value} className="flex items-center gap-2"><input type="radio" name="tripType" value={value} checked={values.tripType === value} onChange={() => setValues(current => ({ ...current, tripType: value, returnDate: value === "ROUND_TRIP" ? current.returnDate || defaultReturnDate : "" }))} />{label}</label>)}
    </div></fieldset>
    <div className="grid gap-4 sm:grid-cols-2">
      <FormField name="departureDate" label="Outbound date" errors={errors} required>{props => <Input {...props} type="date" value={values.departureDate} onChange={e => set("departureDate", e.target.value)} />}</FormField>
      {values.tripType === "ROUND_TRIP" && <FormField name="returnDate" label="Return date" errors={errors} required>{props => <Input {...props} type="date" value={values.returnDate} onChange={e => set("returnDate", e.target.value)} />}</FormField>}
    </div>
    <div className="grid gap-4 sm:grid-cols-3">
      {([ ["adults", "Adults"], ["children", "Children"], ["infants", "Infants"] ] as const).map(([name, label]) => <FormField key={name} name={name} label={label} errors={errors} required={name === "adults"}>{props => <Input {...props} type="number" min={name === "adults" ? 1 : 0} max={9} value={values[name]} onChange={e => set(name, e.target.value)} />}</FormField>)}
    </div>
    <div className="grid gap-4 sm:grid-cols-3">
      <FormField name="cabinClass" label="Cabin (optional)" errors={errors}>{props => <select {...props} value={values.cabinClass} onChange={e => set("cabinClass", e.target.value)}><option value="">Any cabin</option><option value="ECONOMY">Economy</option><option value="PREMIUM_ECONOMY">Premium economy</option><option value="BUSINESS">Business</option><option value="FIRST">First</option></select>}</FormField>
      <FormField name="minPrice" label="Minimum price (optional)" errors={errors}>{props => <Input {...props} type="number" min={0} value={values.minPrice} onChange={e => set("minPrice", e.target.value)} />}</FormField>
      <FormField name="maxPrice" label="Maximum price (optional)" errors={errors}>{props => <Input {...props} type="number" min={0} value={values.maxPrice} onChange={e => set("maxPrice", e.target.value)} />}</FormField>
    </div>
    <Button type="submit" disabled={pending}>{pending ? "Searching..." : "Search flights"}</Button>
  </form>;
}
