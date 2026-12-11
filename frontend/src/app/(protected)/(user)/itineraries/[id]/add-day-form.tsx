"use client";

import { useRef, useState, type FormEvent } from "react";
import { FormField } from "@/components/forms";
import { CityPicker } from "@/components/reference-data";
import { Button } from "@/components/ui/button";
import { errorMessage } from "@/components/feedback";
import { isApiError, type FieldErrors } from "@/lib/api";

export function AddDayForm({ count, disabled, onAdd }: {
  count: number; disabled: boolean; onAdd: (body: { cityId: string; notes?: string }) => Promise<void>;
}) {
  const [cityId, setCityId] = useState("");
  const [notes, setNotes] = useState("");
  const [errors, setErrors] = useState<FieldErrors>({});
  const [error, setError] = useState<string | null>(null);
  const inFlight = useRef(false);
  const full = count >= 60;
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (disabled || full || inFlight.current) return;
    const validation: FieldErrors = {};
    if (!cityId) validation.cityId = ["Choose a city."];
    if (notes.length > 1000) validation.notes = ["Notes must be at most 1000 characters."];
    setErrors(validation);
    setError(null);
    if (Object.keys(validation).length) return;
    inFlight.current = true;
    try {
      await onAdd({ cityId, ...(notes.trim() ? { notes: notes.trim() } : {}) });
      setCityId(""); setNotes("");
    } catch (cause) {
      if (isApiError(cause)) setErrors(cause.fieldErrors);
      setError(errorMessage(cause));
    } finally { inFlight.current = false; }
  }
  return <section aria-labelledby="add-day-title" className="rounded-base border-2 border-border bg-secondary-background p-5 shadow-shadow sm:p-6">
    <h2 id="add-day-title" className="font-display text-2xl">Add a day</h2>
    <p className="mt-2 text-sm">{count} of 60 days used. Choose a city from the shared city list.</p>
    {full && <p role="status" className="mt-2 font-heading">This itinerary has reached the 60-day limit.</p>}
    <form noValidate onSubmit={event => void submit(event)} className="mt-5 flex flex-col gap-4">
      <CityPicker label="City" value={cityId} onChange={value => { setCityId(value); setErrors({}); }}
        required disabled={disabled || full} error={errors.cityId} />
      <FormField name="notes" label="Notes" errors={errors} hint="Optional, up to 1000 characters." disabled={disabled || full}>
        {props => <textarea {...props} maxLength={1000} value={notes} onChange={event => setNotes(event.target.value)}
          className="min-h-24 w-full rounded-base border-2 border-border bg-background p-3 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:opacity-50" />}
      </FormField>
      {error && <p role="alert">{error}</p>}
      <Button type="submit" disabled={disabled || full} className="self-start">Add day</Button>
    </form>
  </section>;
}
