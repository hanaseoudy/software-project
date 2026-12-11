"use client";

// ACC-4 (ACC-09): edit first name, last name, phone number and preferred currency.
//   PATCH /api/users/me  { firstName, lastName, phoneNumber (null removes it), preferredCurrency }
//   200 the updated profile
//   400 { message: "Validation failed", errors: { field: [...] } }  nothing is saved
// Email and role can't be changed here. The preferred currency feeds itinerary budgets (ITN-18).

import { useState, type FormEvent } from "react";

import { useCurrentUser } from "@/components/auth";
import { Spinner, useToast } from "@/components/feedback";
import { FormField } from "@/components/forms";
import { CurrencyPicker, SUPPORTED_CURRENCIES } from "@/components/reference-data";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { apiFetch, isApiError, type FieldErrors } from "@/lib/api";

export interface Profile {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  phoneNumber: string | null;
  role: string;
  preferredCurrency: string;
}

export interface AccountValues {
  firstName: string;
  lastName: string;
  phoneNumber: string;
  preferredCurrency: string;
}

const PHONE_PATTERN = /^\+?\d{7,15}$/;

function toValues(profile: Profile): AccountValues {
  return {
    firstName: profile.firstName,
    lastName: profile.lastName,
    phoneNumber: profile.phoneNumber ?? "",
    preferredCurrency: profile.preferredCurrency,
  };
}

/** Same clean-up as UpdateProfileDto: spaces and dashes are removed. */
function cleanPhone(phone: string): string {
  return phone.replace(/[\s-]/g, "");
}

/** Mirrors UpdateProfileDto so the user sees problems before sending (GEN-13: UX only). */
export function validateAccount({ firstName, lastName, phoneNumber, preferredCurrency }: AccountValues): FieldErrors {
  const errors: FieldErrors = {};
  if (!firstName.trim()) errors.firstName = ["First name cannot be empty"];
  if (!lastName.trim()) errors.lastName = ["Last name cannot be empty"];
  const phone = cleanPhone(phoneNumber);
  if (phone && !PHONE_PATTERN.test(phone)) errors.phoneNumber = ["Phone number must be 7 to 15 digits and may start with +"];
  if (!SUPPORTED_CURRENCIES.some(currency => currency.code === preferredCurrency)) {
    errors.preferredCurrency = ["Choose your preferred currency."];
  }
  return errors;
}

export function AccountForm({ initialProfile }: { initialProfile: Profile }) {
  const { reload } = useCurrentUser();
  const toast = useToast();
  const [profile, setProfile] = useState(initialProfile);
  const [values, setValues] = useState<AccountValues>(() => toValues(initialProfile));
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  function update(field: keyof AccountValues, value: string) {
    setValues(current => ({ ...current, [field]: value }));
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    setFormError(null);
    const clientErrors = validateAccount(values);
    setErrors(clientErrors);
    if (Object.keys(clientErrors).length > 0) return;

    setSaving(true);
    try {
      const phone = cleanPhone(values.phoneNumber);
      const saved = await apiFetch<Profile>("/users/me", {
        method: "PATCH",
        json: {
          firstName: values.firstName.trim(),
          lastName: values.lastName.trim(),
          phoneNumber: phone || null,
          preferredCurrency: values.preferredCurrency,
        },
      });
      setProfile(saved);
      setValues(toValues(saved));
      toast.success("Your profile was saved.");
      void reload();
    } catch (error) {
      if (isApiError(error) && Object.keys(error.fieldErrors).length > 0) {
        setErrors(error.fieldErrors);
      } else {
        setFormError(isApiError(error) ? error.message : "We couldn't save your profile. Please try again.");
      }
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card>
      <CardHeader>
        <h2 className="font-display text-xl font-heading leading-none">Profile</h2>
        <CardDescription className="[overflow-wrap:anywhere]">
          Logged in as <span className="font-heading">{profile.email}</span>. Your email can&apos;t be changed here.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form noValidate onSubmit={handleSubmit} className="flex flex-col gap-6" aria-busy={saving || undefined}>
          {formError && (
            <p role="alert" className="rounded-base border-2 border-border bg-mustard p-4 text-sm font-heading text-foreground [overflow-wrap:anywhere]">
              {formError}
            </p>
          )}

          <div className="flex flex-col gap-6 sm:flex-row sm:gap-4">
            <FormField name="firstName" label="First name" required errors={errors}>
              {props => (
                <Input
                  {...props}
                  autoComplete="given-name"
                  value={values.firstName}
                  disabled={saving}
                  onChange={event => update("firstName", event.target.value)}
                />
              )}
            </FormField>

            <FormField name="lastName" label="Last name" required errors={errors}>
              {props => (
                <Input
                  {...props}
                  autoComplete="family-name"
                  value={values.lastName}
                  disabled={saving}
                  onChange={event => update("lastName", event.target.value)}
                />
              )}
            </FormField>
          </div>

          <FormField
            name="phoneNumber"
            label="Phone number"
            errors={errors}
            hint="7 to 15 digits, may start with +. Leave it empty to remove your number."
          >
            {props => (
              <Input
                {...props}
                type="tel"
                inputMode="tel"
                autoComplete="tel"
                value={values.phoneNumber}
                disabled={saving}
                onChange={event => update("phoneNumber", event.target.value)}
              />
            )}
          </FormField>

          <CurrencyPicker
            name="preferredCurrency"
            label="Preferred currency"
            required
            value={values.preferredCurrency}
            disabled={saving}
            error={errors.preferredCurrency}
            onChange={value => update("preferredCurrency", value)}
          />

          <Button type="submit" disabled={saving} className="self-start">
            {saving && <Spinner />}
            {saving ? "Saving…" : "Save changes"}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
