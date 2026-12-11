"use client";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { FormField } from "@/components/forms";
import { CurrencyPicker } from "@/components/reference-data";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { errorMessage } from "@/components/feedback";
import { isApiError, type FieldErrors } from "@/lib/api";
import { CATEGORIES, entryBody, validateEntry, type Activity, type Budget, type EntryValues } from "./day-data";

export function EntryForm({ mode, initial, disabled, onSave, onCancel }: {
  mode: "activity" | "budget"; initial?: Activity | Budget; disabled: boolean;
  onSave: (body: ReturnType<typeof entryBody>) => Promise<void>; onCancel?: () => void;
}) {
  const activity = initial as Activity | undefined, budget = initial as Budget | undefined;
  const blank: EntryValues = { name: "", description: "", time: "", amount: "", currency: "USD", category: "FOOD" };
  const [value, setValue] = useState<EntryValues>(() => initial ? {
    name: activity?.name ?? "", description: initial.description ?? "", time: activity?.time ?? "",
    amount: String(mode === "activity" ? activity?.cost ?? "" : budget?.amount ?? ""),
    currency: initial.currency ?? "USD", category: budget?.category ?? "FOOD",
  } : blank);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [error, setError] = useState<string | null>(null);
  const lock = useRef(false), mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const change = (key: keyof EntryValues, val: string) => setValue(previous => ({ ...previous, [key]: val }));
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (disabled || lock.current) return;
    const fields = validateEntry(mode, value); setErrors(fields); setError(null);
    if (Object.keys(fields).length) return;
    lock.current = true;
    try {
      await onSave(entryBody(mode, value, Boolean(initial)));
      if (mounted.current && !initial) setValue(blank);
    } catch (cause) {
      if (mounted.current) { if (isApiError(cause)) setErrors(cause.fieldErrors); setError(errorMessage(cause)); }
    } finally { lock.current = false; }
  }
  const label = `${initial ? "Save" : "Add"} ${mode === "activity" ? "activity" : "budget entry"}`;
  return <form aria-label={label} noValidate onSubmit={event => void submit(event)} className="flex min-w-0 flex-col gap-4">
    {mode === "activity" ? <FormField name="name" label="Name" required errors={errors} disabled={disabled}>
      {props => <Input {...props} value={value.name} onChange={event => change("name", event.target.value)} />}
    </FormField> : <FormField name="category" label="Category" required errors={errors} disabled={disabled}>
      {props => <select {...props} value={value.category} onChange={event => change("category", event.target.value)}
        className="min-h-10 w-full rounded-base border-2 border-border bg-background p-2">
        {CATEGORIES.map(category => <option key={category} value={category}>{category.replaceAll("_", " ")}</option>)}
      </select>}
    </FormField>}
    <FormField name="description" label="Description" required={mode === "activity"} errors={errors} disabled={disabled}>
      {props => <textarea {...props} value={value.description} onChange={event => change("description", event.target.value)}
        className="min-h-24 w-full rounded-base border-2 border-border bg-background p-3 focus-visible:outline-2 focus-visible:outline-ring" />}
    </FormField>
    {mode === "activity" && <FormField name="time" label="Time" hint="Optional. Use 24-hour HH:mm." errors={errors} disabled={disabled}>
      {props => <Input {...props} placeholder="14:30" value={value.time} onChange={event => change("time", event.target.value)} />}
    </FormField>}
    <div className="grid gap-4 sm:grid-cols-2">
      <FormField name={mode === "activity" ? "cost" : "amount"} label={mode === "activity" ? "Cost" : "Amount"}
        hint={mode === "activity" ? "Optional. Leave blank for no cost." : "Zero or more, up to two decimal places."}
        required={mode === "budget"} errors={errors} disabled={disabled}>
        {props => <Input {...props} inputMode="decimal" value={value.amount} onChange={event => change("amount", event.target.value)} />}
      </FormField>
      <CurrencyPicker label="Currency" value={value.currency} onChange={currency => change("currency", currency)}
        required={mode === "budget" || value.amount.trim() !== ""}
        disabled={disabled || (mode === "activity" && value.amount.trim() === "")} error={errors.currency} />
    </div>
    {error && <p role="alert">{error}</p>}
    <div className="flex flex-wrap gap-3"><Button type="submit" disabled={disabled}>{label}</Button>
      {onCancel && <Button type="button" variant="secondary" disabled={disabled} onClick={onCancel}>Cancel editing</Button>}
    </div>
  </form>;
}
