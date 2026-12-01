"use client";

// HTL-11 (HTL-09, HTL-10): the hotel's check-in and check-out times and cancellation tiers,
// saved together with PUT /api/hotels/:id/policies (the tier list replaces the old one).
// Removing a saved tier asks first (GEN-03); it is only gone once the form is saved.

import { Plus, Save, Trash2 } from "lucide-react";
import { useState, type FormEvent } from "react";

import { ConfirmDialog } from "@/components/dialogs";
import { Spinner, useToast } from "@/components/feedback";
import { FormField } from "@/components/forms";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { apiFetch, isApiError, type FieldErrors } from "@/lib/api";

import {
  MAX_TIERS,
  describeTiers,
  newRowKey,
  previewTiers,
  hasShownFieldError,
  tierField,
  toPoliciesBody,
  validatePolicies,
  valuesFromPolicies,
  type HotelPolicies,
  type PoliciesValues,
} from "./policy-rules";

interface Props {
  hotelId: string;
  initialPolicies: HotelPolicies;
}

export function PoliciesForm({ hotelId, initialPolicies }: Props) {
  const toast = useToast();
  const [values, setValues] = useState<PoliciesValues>(() => valuesFromPolicies(initialPolicies));
  const [errors, setErrors] = useState<FieldErrors>({});
  const [message, setMessage] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const setRow = (key: string, field: "days" | "refund", value: string) =>
    setValues((v) => ({ ...v, tiers: v.tiers.map((row) => (row.key === key ? { ...row, [field]: value } : row)) }));

  const removeRow = (key: string) => {
    setValues((v) => ({ ...v, tiers: v.tiers.filter((row) => row.key !== key) }));
    setErrors({});
  };

  const addRow = () =>
    setValues((v) => ({ ...v, tiers: [...v.tiers, { key: newRowKey(), days: "", refund: "", saved: false }] }));

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage(null);
    const clientErrors = validatePolicies(values);
    setErrors(clientErrors);
    if (Object.keys(clientErrors).length > 0) return;
    setSaving(true);
    try {
      const saved = await apiFetch<HotelPolicies>(`/hotels/${encodeURIComponent(hotelId)}/policies`, {
        method: "PUT",
        json: toPoliciesBody(values),
      });
      setValues(valuesFromPolicies(saved));
      toast.success("Policies saved");
    } catch (error) {
      if (isApiError(error) && Object.keys(error.fieldErrors).length > 0) {
        setErrors(error.fieldErrors);
        // A field error with no matching input would otherwise show nothing.
        if (!hasShownFieldError(error.fieldErrors)) {
          setMessage(Object.values(error.fieldErrors).flat().join(" ") || error.message);
        }
      } else setMessage(isApiError(error) ? error.message : "We couldn't save the policies. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  const tierListErrors = errors.cancellationTiers;
  const preview = describeTiers(previewTiers(values.tiers));

  return (
    <form noValidate onSubmit={handleSubmit} className="flex flex-col gap-6" aria-busy={saving || undefined}>
      <Card>
        <CardHeader>
          <CardTitle className="font-display text-xl">Check-in and check-out times</CardTitle>
          <CardDescription>Shown on your hotel page and on every booking summary.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          <FormField name="checkInTime" label="Check-in from" required errors={errors}>
            {(props) => (
              <Input
                {...props}
                type="time"
                value={values.checkInTime}
                disabled={saving}
                onChange={(e) => setValues((v) => ({ ...v, checkInTime: e.target.value }))}
              />
            )}
          </FormField>
          <FormField name="checkOutTime" label="Check-out by" required errors={errors}>
            {(props) => (
              <Input
                {...props}
                type="time"
                value={values.checkOutTime}
                disabled={saving}
                onChange={(e) => setValues((v) => ({ ...v, checkOutTime: e.target.value }))}
              />
            )}
          </FormField>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="font-display text-xl">Cancellation tiers</CardTitle>
          <CardDescription>
            Each tier gives a refund to guests who cancel at least that many days before check-in. A cancellation gets
            the tier with the most days that still fits; if none fits, there is no refund. Each number of days can be
            used once.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          {values.tiers.length === 0 ? (
            <p className="text-sm">No tiers yet. Without tiers, guests who cancel get no refund.</p>
          ) : (
            <ul className="flex flex-col gap-3" aria-label="Cancellation tiers">
              {values.tiers.map((row, index) => {
                const label = `Tier ${index + 1}`;
                const removeButton = (
                  <Button type="button" size="sm" variant="secondary" disabled={saving} aria-label={`Remove tier ${index + 1}`}>
                    <Trash2 aria-hidden="true" />
                    Remove
                  </Button>
                );
                return (
                  <li
                    key={row.key}
                    className="flex flex-col gap-3 rounded-base border-2 border-border bg-secondary-background p-3 sm:flex-row sm:items-start"
                  >
                    <span className="font-heading sm:w-16 sm:pt-8">{label}</span>
                    <div className="grid flex-1 gap-3 sm:grid-cols-2">
                      <FormField
                        id={`${row.key}-days`}
                        name={tierField(index, "daysBeforeCheckIn")}
                        label="Days before check-in"
                        required
                        errors={errors}
                      >
                        {(props) => (
                          <Input
                            {...props}
                            type="number"
                            inputMode="numeric"
                            min={0}
                            step={1}
                            value={row.days}
                            disabled={saving}
                            onChange={(e) => setRow(row.key, "days", e.target.value)}
                          />
                        )}
                      </FormField>
                      <FormField
                        id={`${row.key}-refund`}
                        name={tierField(index, "refundPercentage")}
                        label="Refund (%)"
                        required
                        errors={errors}
                      >
                        {(props) => (
                          <Input
                            {...props}
                            type="number"
                            inputMode="decimal"
                            min={0}
                            max={100}
                            value={row.refund}
                            disabled={saving}
                            onChange={(e) => setRow(row.key, "refund", e.target.value)}
                          />
                        )}
                      </FormField>
                    </div>
                    <div className="sm:pt-7">
                      {row.saved ? (
                        <ConfirmDialog
                          trigger={removeButton}
                          title={`Remove tier ${index + 1}?`}
                          description="The tier is removed when you save the policies. Bookings that are already cancelled keep their refund."
                          confirmLabel="Remove tier"
                          onConfirm={() => removeRow(row.key)}
                        />
                      ) : (
                        <Button
                          type="button"
                          size="sm"
                          variant="secondary"
                          disabled={saving}
                          aria-label={`Remove tier ${index + 1}`}
                          onClick={() => removeRow(row.key)}
                        >
                          <Trash2 aria-hidden="true" />
                          Remove
                        </Button>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}

          {tierListErrors && (
            <ul role="alert" className="flex flex-col gap-1 text-sm font-heading text-main">
              {tierListErrors.map((problem) => (
                <li key={problem}>{problem}</li>
              ))}
            </ul>
          )}

          <div>
            <Button type="button" variant="secondary" disabled={saving || values.tiers.length >= MAX_TIERS} onClick={addRow}>
              <Plus aria-hidden="true" />
              Add tier
            </Button>
            {values.tiers.length >= MAX_TIERS && <p className="mt-2 text-sm">You can have at most {MAX_TIERS} tiers.</p>}
          </div>

          <section aria-labelledby="preview-heading" className="rounded-base border-2 border-border bg-background p-3">
            <h2 id="preview-heading" className="font-heading">
              What guests will get
            </h2>
            <ul className="mt-2 list-disc pl-5 text-sm">
              {preview.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          </section>
        </CardContent>
      </Card>

      {message && (
        <p role="alert" className="font-heading text-main">
          {message}
        </p>
      )}
      {errors.policies && (
        <p role="alert" className="font-heading text-main">
          {errors.policies.join(" ")}
        </p>
      )}
      <div>
        <Button type="submit" disabled={saving}>
          {saving ? <Spinner /> : <Save aria-hidden="true" />}
          {saving ? "Saving…" : "Save policies"}
        </Button>
      </div>
    </form>
  );
}
