"use client";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { CityPicker } from "@/components/reference-data";
import { FormField } from "@/components/forms";
import { Button } from "@/components/ui/button";
import { errorMessage } from "@/components/feedback";
import { isApiError, type FieldErrors } from "@/lib/api";
import type { Day } from "./day-data";

export function DayEditor({ day, disabled, onSave }: { day: Day; disabled: boolean; onSave: (body: { cityId: string; notes: string }) => Promise<void> }) {
  const [cityId, setCity] = useState(day.cityId), [notes, setNotes] = useState(day.notes);
  const [errors, setErrors] = useState<FieldErrors>({}), [error, setError] = useState<string | null>(null);
  const lock = useRef(false), mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  async function submit(event: FormEvent) {
    event.preventDefault(); if (disabled || lock.current) return;
    const fields: FieldErrors = {};
    if (!cityId) fields.cityId = ["Choose a city."];
    if (notes.length > 1000) fields.notes = ["Notes must be at most 1000 characters."];
    setErrors(fields); setError(null); if (Object.keys(fields).length) return;
    lock.current = true;
    try { await onSave({ cityId, notes }); }
    catch (cause) { if (mounted.current) { if (isApiError(cause)) setErrors(cause.fieldErrors); setError(errorMessage(cause)); } }
    finally { lock.current = false; }
  }
  return <form aria-label="Edit day" noValidate onSubmit={event => void submit(event)} className="flex flex-col gap-4">
    <CityPicker label="City" required value={cityId} onChange={setCity} error={errors.cityId} disabled={disabled} />
    <FormField name="notes" label="Notes" errors={errors} hint="Optional, up to 1000 characters." disabled={disabled}>
      {props => <textarea {...props} value={notes} maxLength={1000} onChange={event => setNotes(event.target.value)}
        className="min-h-24 w-full rounded-base border-2 border-border bg-background p-3 focus-visible:outline-2 focus-visible:outline-ring" />}
    </FormField>
    {error && <p role="alert">{error}</p>}
    <Button type="submit" disabled={disabled} className="self-start">Save day</Button>
  </form>;
}
