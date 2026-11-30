"use client";

// FLT-11 (FLT-08, FLT-09): the airline moderator sets the extra baggage policy and the
// cancellation tiers of their own airline (the id is the moderator's providerId).
//   GET /api/airlines/:id                    -> the current policies
//   PUT /api/airlines/:id/baggage-policy     { extraBagPrice, maxExtraBagsPerPassenger }
//   PUT /api/airlines/:id/cancellation-policy { rules: [{ daysBeforeDeparture, refundPercent }] }
// The client checks mirror the DTOs (UX only, GEN-13); the backend's errors are shown next
// to the field (GEN-02), also for nested paths such as rules.0.refundPercent.

import { Plus, X } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useState, type FormEvent } from "react";

import { useCurrentUser } from "@/components/auth";
import { ErrorState, LoadingState, Spinner, useToast } from "@/components/feedback";
import { FormField } from "@/components/forms";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { apiFetch, isApiError, type FieldErrors } from "@/lib/api";

export interface BaggageValues {
  extraBagPrice: string;
  maxExtraBagsPerPassenger: string;
}

export interface TierValues {
  key: number;
  daysBeforeDeparture: string;
  refundPercent: string;
}

interface AirlinePolicy {
  baggagePolicy?: { extraBagPrice?: number; maxExtraBagsPerPassenger?: number };
  cancellationPolicy?: { rules?: { daysBeforeDeparture: number; refundPercent: number }[] };
}

const WHOLE = /^\d+$/;

/** FLT-08: price per extra bag > 0 (two decimals at most), max extra bags a whole number >= 0. */
export function validateBaggage(values: BaggageValues): FieldErrors {
  const errors: FieldErrors = {};
  const price = values.extraBagPrice.trim();
  if (!price) errors.extraBagPrice = ["Enter the price per extra bag."];
  else if (!/^\d+(\.\d{1,2})?$/.test(price) || Number(price) <= 0) {
    errors.extraBagPrice = ["The price must be greater than 0, with at most 2 decimals."];
  }
  const max = values.maxExtraBagsPerPassenger.trim();
  if (!max) errors.maxExtraBagsPerPassenger = ["Enter the maximum extra bags per passenger (0 or more)."];
  else if (!WHOLE.test(max)) errors.maxExtraBagsPerPassenger = ["Use a whole number, 0 or more."];
  return errors;
}

export function toBaggageBody(values: BaggageValues) {
  return {
    extraBagPrice: Number(values.extraBagPrice.trim()),
    maxExtraBagsPerPassenger: Number(values.maxExtraBagsPerPassenger.trim()),
  };
}

/** FLT-09: whole days >= 0, each threshold used once, refund 0 to 100. Keys are `rules.<index>.<field>`. */
export function validateTiers(tiers: TierValues[]): FieldErrors {
  const errors: FieldErrors = {};
  const seen = new Map<number, number>();
  tiers.forEach((tier, index) => {
    const days = tier.daysBeforeDeparture.trim();
    if (!days) errors[`rules.${index}.daysBeforeDeparture`] = ["Enter the days before departure."];
    else if (!WHOLE.test(days)) errors[`rules.${index}.daysBeforeDeparture`] = ["Use a whole number, 0 or more."];
    else if (seen.has(Number(days))) {
      errors[`rules.${index}.daysBeforeDeparture`] = [`Another tier already uses ${Number(days)} days.`];
    } else seen.set(Number(days), index);

    const refund = tier.refundPercent.trim();
    if (!refund) errors[`rules.${index}.refundPercent`] = ["Enter the refund percentage."];
    else if (!/^\d+(\.\d+)?$/.test(refund) || Number(refund) > 100) {
      errors[`rules.${index}.refundPercent`] = ["The refund must be between 0 and 100."];
    }
  });
  return errors;
}

export function toCancellationBody(tiers: TierValues[]) {
  return {
    rules: tiers.map((tier) => ({
      daysBeforeDeparture: Number(tier.daysBeforeDeparture.trim()),
      refundPercent: Number(tier.refundPercent.trim()),
    })),
  };
}

/**
 * Backend errors under a key that no field shows (for example `rules`, where ArrayUnique
 * reports a repeated threshold) would otherwise be lost: they are returned as one message
 * for the area above the buttons.
 */
export function unshownMessages(fieldErrors: FieldErrors, isShown: (key: string) => boolean): string | null {
  const messages = Object.entries(fieldErrors)
    .filter(([key]) => !isShown(key))
    .flatMap(([, list]) => list);
  return messages.length ? messages.join(" ") : null;
}

export function AirlinePolicies() {
  const { user, status } = useCurrentUser();
  if (status === "loading") return <LoadingState label="Loading your airline" />;
  const airlineId = user?.providerType === "airline" ? user.providerId : null;
  if (!airlineId) {
    return (
      <ErrorState
        title="No airline is linked to your account"
        backHref="/airline"
        message="Ask an admin to link your moderator account to an airline, then try again."
      />
    );
  }
  return <PoliciesLoader airlineId={airlineId} />;
}

function PoliciesLoader({ airlineId }: { airlineId: string }) {
  const [policy, setPolicy] = useState<AirlinePolicy | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [attempt, setAttempt] = useState(0);

  const load = useCallback(() => {
    setError(null);
    setPolicy(null);
    setAttempt((n) => n + 1);
  }, []);

  useEffect(() => {
    let cancelled = false;
    apiFetch<AirlinePolicy>(`/airlines/${encodeURIComponent(airlineId)}`)
      .then((result) => !cancelled && setPolicy(result ?? {}))
      .catch((cause) => !cancelled && setError(cause ?? new Error("failed")));
    return () => {
      cancelled = true;
    };
  }, [airlineId, attempt]);

  if (error) return <ErrorState error={error} onRetry={load} backHref="/airline" />;
  if (!policy) return <LoadingState label="Loading your policies" />;

  return (
    <div className="flex flex-col gap-6">
      <BaggageCard airlineId={airlineId} initial={policy.baggagePolicy} />
      <CancellationCard airlineId={airlineId} initial={policy.cancellationPolicy?.rules ?? []} />
    </div>
  );
}

function BaggageCard({ airlineId, initial }: { airlineId: string; initial: AirlinePolicy["baggagePolicy"] }) {
  const toast = useToast();
  const [values, setValues] = useState<BaggageValues>({
    extraBagPrice: initial?.extraBagPrice ? String(initial.extraBagPrice) : "",
    maxExtraBagsPerPassenger: initial?.maxExtraBagsPerPassenger !== undefined ? String(initial.maxExtraBagsPerPassenger) : "",
  });
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    setFormError(null);
    const clientErrors = validateBaggage(values);
    setErrors(clientErrors);
    if (Object.keys(clientErrors).length > 0) return;
    setSaving(true);
    try {
      await apiFetch(`/airlines/${encodeURIComponent(airlineId)}/baggage-policy`, {
        method: "PUT",
        json: toBaggageBody(values),
      });
      toast.success("Baggage policy saved");
    } catch (error) {
      if (isApiError(error) && Object.keys(error.fieldErrors).length > 0) {
        setErrors(error.fieldErrors);
        setFormError(unshownMessages(error.fieldErrors, (key) => key in values));
      } else setFormError(isApiError(error) ? error.message : "We couldn't save the baggage policy. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="font-display text-xl">Extra baggage</CardTitle>
        <CardDescription>
          Each extra bag has the same maximum weight as the cabin&apos;s free baggage allowance. Prices are in USD.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form noValidate onSubmit={handleSubmit} className="flex flex-col gap-6" aria-busy={saving || undefined}>
          <div className="grid gap-6 sm:grid-cols-2">
            <FormField name="extraBagPrice" label="Price per extra bag (USD)" required errors={errors}>
              {(props) => (
                <Input
                  {...props}
                  inputMode="decimal"
                  value={values.extraBagPrice}
                  disabled={saving}
                  onChange={(event) => setValues({ ...values, extraBagPrice: event.target.value })}
                />
              )}
            </FormField>
            <FormField
              name="maxExtraBagsPerPassenger"
              label="Maximum extra bags per passenger"
              required
              errors={errors}
              hint="Use 0 to allow no extra bags."
            >
              {(props) => (
                <Input
                  {...props}
                  inputMode="numeric"
                  value={values.maxExtraBagsPerPassenger}
                  disabled={saving}
                  onChange={(event) => setValues({ ...values, maxExtraBagsPerPassenger: event.target.value })}
                />
              )}
            </FormField>
          </div>
          {formError && (
            <p role="alert" className="text-sm font-heading text-main">
              {formError}
            </p>
          )}
          <div>
            <Button type="submit" disabled={saving}>
              {saving && <Spinner />}
              Save baggage policy
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}

let nextKey = 1;

function CancellationCard({
  airlineId,
  initial,
}: {
  airlineId: string;
  initial: { daysBeforeDeparture: number; refundPercent: number }[];
}) {
  const toast = useToast();
  const [tiers, setTiers] = useState<TierValues[]>(() =>
    initial.map((rule) => ({
      key: nextKey++,
      daysBeforeDeparture: String(rule.daysBeforeDeparture),
      refundPercent: String(rule.refundPercent),
    })),
  );
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  function update(key: number, field: "daysBeforeDeparture" | "refundPercent", value: string) {
    setTiers((current) => current.map((tier) => (tier.key === key ? { ...tier, [field]: value } : tier)));
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    setFormError(null);
    const clientErrors = validateTiers(tiers);
    setErrors(clientErrors);
    if (Object.keys(clientErrors).length > 0) return;
    setSaving(true);
    try {
      await apiFetch(`/airlines/${encodeURIComponent(airlineId)}/cancellation-policy`, {
        method: "PUT",
        json: toCancellationBody(tiers),
      });
      toast.success("Cancellation policy saved");
    } catch (error) {
      if (isApiError(error) && Object.keys(error.fieldErrors).length > 0) {
        setErrors(error.fieldErrors);
        setFormError(
          unshownMessages(error.fieldErrors, (key) => {
            const match = /^rules\.(\d+)\.(daysBeforeDeparture|refundPercent)$/.exec(key);
            return match !== null && Number(match[1]) < tiers.length;
          }),
        );
      } else setFormError(isApiError(error) ? error.message : "We couldn't save the cancellation policy. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="font-display text-xl">Cancellation tiers</CardTitle>
        <CardDescription>
          A cancellation uses the tier with the highest days-before-departure that does not exceed the days left. If
          no tier applies, the refund is 0%. Changes are saved when you press Save.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form noValidate onSubmit={handleSubmit} className="flex flex-col gap-6" aria-busy={saving || undefined}>
          {tiers.length === 0 ? (
            <p className="text-sm">No tiers yet, so every cancellation gets a 0% refund.</p>
          ) : (
            <ul className="flex flex-col gap-4">
              {tiers.map((tier, index) => (
                <li key={tier.key} className="flex flex-col gap-3 sm:flex-row sm:items-start">
                  <FormField
                    name={`rules.${index}.daysBeforeDeparture`}
                    label={`Tier ${index + 1}: days before departure`}
                    required
                    errors={errors}
                  >
                    {(props) => (
                      <Input
                        {...props}
                        inputMode="numeric"
                        value={tier.daysBeforeDeparture}
                        disabled={saving}
                        onChange={(event) => update(tier.key, "daysBeforeDeparture", event.target.value)}
                      />
                    )}
                  </FormField>
                  <FormField
                    name={`rules.${index}.refundPercent`}
                    label={`Tier ${index + 1}: refund (%)`}
                    required
                    errors={errors}
                  >
                    {(props) => (
                      <Input
                        {...props}
                        inputMode="decimal"
                        value={tier.refundPercent}
                        disabled={saving}
                        onChange={(event) => update(tier.key, "refundPercent", event.target.value)}
                      />
                    )}
                  </FormField>
                  <Button
                    type="button"
                    variant="neutral"
                    size="icon"
                    disabled={saving}
                    aria-label={`Remove tier ${index + 1}`}
                    className="sm:mt-8"
                    onClick={() => {
                      setTiers((current) => current.filter((item) => item.key !== tier.key));
                      setErrors({});
                    }}
                  >
                    <X aria-hidden="true" className="size-4" />
                  </Button>
                </li>
              ))}
            </ul>
          )}
          {formError && (
            <p role="alert" className="text-sm font-heading text-main">
              {formError}
            </p>
          )}
          <div className="flex flex-wrap gap-3">
            <Button
              type="button"
              variant="secondary"
              disabled={saving}
              onClick={() =>
                setTiers((current) => [...current, { key: nextKey++, daysBeforeDeparture: "", refundPercent: "" }])
              }
            >
              <Plus aria-hidden="true" className="size-4" /> Add tier
            </Button>
            <Button type="submit" disabled={saving}>
              {saving && <Spinner />}
              Save cancellation policy
            </Button>
            <Link href="/airline" className={buttonVariants({ variant: "neutral" })}>
              Back to dashboard
            </Link>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
