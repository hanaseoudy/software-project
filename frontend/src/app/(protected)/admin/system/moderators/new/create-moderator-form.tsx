"use client";

// ACC-8 (ACC-13): the admin creates a hotel or airline moderator.
//   POST /api/admin/moderators
//     { firstName, lastName, email, temporaryPassword, providerType: "hotel" | "airline", providerId }
//   201 { id, firstName, lastName, email, role, providerType, providerId, mustChangePassword: true }
//   400 field errors · 404 the hotel or airline doesn't exist · 409 { errors: { email: [...] } }
// The moderator must change the temporary password at the first login (ACC-13, ACC-08).

import { ChevronDown } from "lucide-react";
import Link from "next/link";
import { useState, type FormEvent } from "react";

import { Spinner } from "@/components/feedback";
import { FormField } from "@/components/forms";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { apiFetch, isApiError, type FieldErrors } from "@/lib/api";
import { cn } from "@/lib/utils";

export interface ProviderOption {
  id: string;
  name: string;
  isActive: boolean;
}

export type ProviderType = "hotel" | "airline";

export interface ModeratorValues {
  firstName: string;
  lastName: string;
  email: string;
  providerType: ProviderType | "";
  providerId: string;
  temporaryPassword: string;
}

interface CreatedModerator {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  providerType: ProviderType;
  providerId: string;
}

/** The fields this form shows; a backend error for any other field is shown above the form. */
const FORM_FIELDS = ["firstName", "lastName", "email", "providerType", "providerId", "temporaryPassword"];

const EMPTY: ModeratorValues = {
  firstName: "",
  lastName: "",
  email: "",
  providerType: "",
  providerId: "",
  temporaryPassword: "",
};

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const selectClass =
  "h-10 w-full appearance-none rounded-base border-2 bg-secondary-background py-2 pr-9 pl-3 text-sm font-base text-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:cursor-not-allowed disabled:opacity-50";

function utf8Bytes(text: string): number {
  let bytes = 0;
  for (const char of text) {
    const code = char.codePointAt(0)!;
    bytes += code < 0x80 ? 1 : code < 0x800 ? 2 : code < 0x10000 ? 3 : 4;
  }
  return bytes;
}

/** Mirrors CreateModeratorDto so the admin sees problems before sending (GEN-13: UX only). */
export function validateModerator(values: ModeratorValues): FieldErrors {
  const errors: FieldErrors = {};
  if (!values.firstName.trim()) errors.firstName = ["First name is required"];
  if (!values.lastName.trim()) errors.lastName = ["Last name is required"];
  const email = values.email.trim();
  if (!email) errors.email = ["Enter the moderator's email address."];
  else if (!EMAIL_PATTERN.test(email)) errors.email = ["Email is invalid"];
  if (!values.providerType) errors.providerType = ["Choose hotel or airline moderator."];
  else if (!values.providerId) {
    errors.providerId = [values.providerType === "hotel" ? "Choose the hotel." : "Choose the airline."];
  }
  const password = values.temporaryPassword;
  if (!password) {
    errors.temporaryPassword = ["Enter a temporary password."];
  } else {
    const rules: string[] = [];
    if (password.length < 8) rules.push("Password must be at least 8 characters");
    if (utf8Bytes(password) > 72) rules.push("Password must be at most 72 bytes");
    if (!/[A-Za-z]/.test(password) || !/\d/.test(password)) rules.push("Password must contain at least one letter and one digit");
    if (rules.length) errors.temporaryPassword = rules;
  }
  return errors;
}

export function CreateModeratorForm({ airlines, hotels }: { airlines: ProviderOption[]; hotels: ProviderOption[] }) {
  const [values, setValues] = useState<ModeratorValues>(EMPTY);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [created, setCreated] = useState<{ moderator: CreatedModerator; providerName: string } | null>(null);

  const providers = values.providerType === "hotel" ? hotels : values.providerType === "airline" ? airlines : [];

  function update<K extends keyof ModeratorValues>(field: K, value: ModeratorValues[K]) {
    setValues((current) => ({ ...current, [field]: value }));
  }

  function changeType(type: ModeratorValues["providerType"]) {
    // a hotel id is never a valid airline id, so the picked provider is cleared
    setValues((current) => ({ ...current, providerType: type, providerId: "" }));
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    setFormError(null);
    const clientErrors = validateModerator(values);
    setErrors(clientErrors);
    if (Object.keys(clientErrors).length > 0) return;

    setSaving(true);
    try {
      const moderator = await apiFetch<CreatedModerator>("/admin/moderators", {
        method: "POST",
        json: {
          firstName: values.firstName.trim(),
          lastName: values.lastName.trim(),
          email: values.email.trim(),
          temporaryPassword: values.temporaryPassword,
          providerType: values.providerType,
          providerId: values.providerId,
        },
      });
      const providerName = providers.find((p) => p.id === values.providerId)?.name ?? "";
      setCreated({ moderator, providerName });
    } catch (error) {
      if (isApiError(error) && Object.keys(error.fieldErrors).length > 0) {
        setErrors(error.fieldErrors);
        // GEN-02: never hide a backend error just because the form has no field with that name
        const other = Object.entries(error.fieldErrors)
          .filter(([field]) => !FORM_FIELDS.includes(field))
          .flatMap(([, messages]) => messages);
        if (other.length > 0) setFormError(other.join(" "));
      } else if (isApiError(error) && error.status === 404) {
        // the hotel or airline was removed after this page loaded
        setErrors({ providerId: [error.message] });
      } else {
        setFormError(isApiError(error) ? error.message : "We couldn't create the moderator. Please try again.");
      }
    } finally {
      setSaving(false);
    }
  }

  function createAnother() {
    setValues(EMPTY);
    setErrors({});
    setFormError(null);
    setCreated(null);
  }

  if (created) {
    const { moderator, providerName } = created;
    return (
      <Card>
        <CardHeader>
          <h2 className="font-display text-2xl font-heading leading-none">Moderator created</h2>
          <CardDescription className="[overflow-wrap:anywhere]">
            {moderator.firstName} {moderator.lastName} · {moderator.email}
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-6">
          <p role="status" className="[overflow-wrap:anywhere]">
            {moderator.providerType === "hotel" ? "Hotel" : "Airline"} moderator for{" "}
            <span className="font-heading">{providerName || "the chosen provider"}</span>. Give them the temporary
            password yourself; they must choose a new password the first time they log in.
          </p>
          <div className="flex flex-wrap gap-3">
            <Button type="button" onClick={createAnother}>
              Create another moderator
            </Button>
            <Link href="/admin/system/accounts?role=moderator" className={buttonVariants({ variant: "secondary" })}>
              See all moderators
            </Link>
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardContent className="pt-6">
        <form noValidate onSubmit={handleSubmit} className="flex flex-col gap-6" aria-busy={saving || undefined}>
          {formError && (
            <p
              role="alert"
              className="rounded-base border-2 border-border bg-mustard p-4 text-sm font-heading text-foreground [overflow-wrap:anywhere]"
            >
              {formError}
            </p>
          )}

          <div className="flex flex-col gap-6 sm:flex-row sm:gap-4">
            <FormField name="firstName" label="First name" required errors={errors}>
              {(props) => (
                <Input
                  {...props}
                  autoComplete="off"
                  value={values.firstName}
                  disabled={saving}
                  onChange={(event) => update("firstName", event.target.value)}
                />
              )}
            </FormField>
            <FormField name="lastName" label="Last name" required errors={errors}>
              {(props) => (
                <Input
                  {...props}
                  autoComplete="off"
                  value={values.lastName}
                  disabled={saving}
                  onChange={(event) => update("lastName", event.target.value)}
                />
              )}
            </FormField>
          </div>

          <FormField name="email" label="Email" required errors={errors}>
            {(props) => (
              <Input
                {...props}
                type="email"
                inputMode="email"
                autoComplete="off"
                value={values.email}
                disabled={saving}
                onChange={(event) => update("email", event.target.value)}
              />
            )}
          </FormField>

          <FormField name="providerType" label="Role" required errors={errors}>
            {(props) => (
              <div className="relative">
                <select
                  {...props}
                  value={values.providerType}
                  disabled={saving}
                  onChange={(event) => changeType(event.target.value as ModeratorValues["providerType"])}
                  className={cn(selectClass, props["aria-invalid"] ? "border-main" : "border-border")}
                >
                  <option value="">Choose a role</option>
                  <option value="hotel">Hotel moderator</option>
                  <option value="airline">Airline moderator</option>
                </select>
                <ChevronDown aria-hidden="true" className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2" />
              </div>
            )}
          </FormField>

          <FormField
            name="providerId"
            label={values.providerType === "airline" ? "Airline" : values.providerType === "hotel" ? "Hotel" : "Hotel or airline"}
            required
            errors={errors}
            hint={
              !values.providerType
                ? "Choose the role first."
                : providers.length === 0
                  ? `There are no ${values.providerType === "hotel" ? "hotels" : "airlines"} yet.`
                  : "The moderator will manage only this one."
            }
          >
            {(props) => (
              <div className="relative">
                <select
                  {...props}
                  value={values.providerId}
                  disabled={saving || providers.length === 0}
                  onChange={(event) => update("providerId", event.target.value)}
                  className={cn(selectClass, props["aria-invalid"] ? "border-main" : "border-border")}
                >
                  <option value="">
                    {values.providerType === "airline" ? "Choose an airline" : values.providerType === "hotel" ? "Choose a hotel" : "—"}
                  </option>
                  {providers.map((provider) => (
                    <option key={provider.id} value={provider.id}>
                      {provider.isActive ? provider.name : `${provider.name} (deactivated)`}
                    </option>
                  ))}
                </select>
                <ChevronDown aria-hidden="true" className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2" />
              </div>
            )}
          </FormField>

          {/* Tells the browser's password manager the password belongs to the new account,
              not to the admin who is logged in. */}
          <input type="text" name="username" autoComplete="username" value={values.email} readOnly hidden />
          <FormField
            name="temporaryPassword"
            label="Temporary password"
            required
            errors={errors}
            hint="At least 8 characters, with a letter and a digit. Give it to the moderator yourself."
          >
            {(props) => (
              <Input
                {...props}
                type="password"
                autoComplete="new-password"
                value={values.temporaryPassword}
                disabled={saving}
                onChange={(event) => update("temporaryPassword", event.target.value)}
              />
            )}
          </FormField>

          <Button type="submit" disabled={saving} className="self-start">
            {saving && <Spinner />}
            {saving ? "Creating…" : "Create moderator"}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
