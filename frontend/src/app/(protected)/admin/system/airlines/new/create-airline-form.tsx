"use client";

// FLT-15 (FLT-01): the admin creates an airline profile with POST /api/airlines.
// Name (up to 30 characters), code (2 to 3 uppercase letters or digits, for example MS)
// and an optional description (up to 100 characters). The backend stays the authority for
// every rule (GEN-13); its field errors are shown next to each field (GEN-02).
//
// The logo: POST /api/airlines/:id/logo is only open to the airline's own moderator (the
// backend checks the role and that the moderator belongs to the airline), so an admin
// cannot upload it here. Like the hotel page (HTL-15) does for photos, this page says that
// the logo is added by the airline's moderator from the airline profile.

import Link from "next/link";
import { useState, type FormEvent } from "react";

import { Spinner, useToast } from "@/components/feedback";
import { FormField } from "@/components/forms";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { apiFetch, isApiError, type FieldErrors } from "@/lib/api";

export const NAME_MAX_LENGTH = 30;
export const DESCRIPTION_MAX_LENGTH = 100;
export const CODE_PATTERN = /^[A-Z0-9]{2,3}$/;

export interface AirlineValues {
  name: string;
  code: string;
  description: string;
}

interface CreatedAirline {
  id?: string;
  _id?: string;
  name: string;
  code?: string;
}

const EMPTY: AirlineValues = { name: "", code: "", description: "" };

/** The checks CreateAirlineDto also makes, so the admin sees them before sending (UX only). */
export function validateAirline(values: AirlineValues): FieldErrors {
  const errors: FieldErrors = {};
  const name = values.name.trim();
  if (!name) errors.name = ["Enter the airline name."];
  else if (name.length > NAME_MAX_LENGTH) errors.name = [`The name can have at most ${NAME_MAX_LENGTH} characters.`];
  const code = values.code.trim().toUpperCase();
  if (!code) errors.code = ["Enter the airline code, for example MS."];
  else if (!CODE_PATTERN.test(code)) errors.code = ["Use 2 or 3 letters or digits, for example MS."];
  if (values.description.trim().length > DESCRIPTION_MAX_LENGTH) {
    errors.description = [`The description can have at most ${DESCRIPTION_MAX_LENGTH} characters.`];
  }
  return errors;
}

/** The POST /api/airlines body. An empty description is left out. */
export function toCreateAirlineBody(values: AirlineValues) {
  const description = values.description.trim();
  return {
    name: values.name.trim(),
    code: values.code.trim().toUpperCase(),
    ...(description ? { description } : {}),
  };
}

const textareaClass =
  "flex min-h-24 w-full rounded-base border-2 border-border bg-secondary-background px-3 py-2 text-sm font-base text-foreground placeholder:text-foreground/50 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:cursor-not-allowed disabled:opacity-50";

export function CreateAirlineForm() {
  const toast = useToast();
  const [values, setValues] = useState<AirlineValues>(EMPTY);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [created, setCreated] = useState<{ id: string; name: string; code: string } | null>(null);

  function set<K extends keyof AirlineValues>(key: K, value: AirlineValues[K]) {
    setValues((current) => ({ ...current, [key]: value }));
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    setFormError(null);
    const clientErrors = validateAirline(values);
    setErrors(clientErrors);
    if (Object.keys(clientErrors).length > 0) return;

    setSaving(true);
    try {
      const body = toCreateAirlineBody(values);
      const airline = await apiFetch<CreatedAirline>("/airlines", { method: "POST", json: body });
      toast.success("Airline created");
      setCreated({ id: airline.id ?? airline._id ?? "", name: airline.name ?? body.name, code: airline.code ?? body.code });
    } catch (error) {
      if (isApiError(error) && Object.keys(error.fieldErrors).length > 0) {
        setErrors(error.fieldErrors);
      } else if (isApiError(error) && error.status === 409) {
        // The name and the code are each unique; the message says which one is taken.
        setErrors({ [/code/i.test(error.message) ? "code" : "name"]: [error.message] });
      } else {
        setFormError(isApiError(error) ? error.message : "We couldn't create the airline. Please try again.");
      }
    } finally {
      setSaving(false);
    }
  }

  function startAgain() {
    setValues(EMPTY);
    setErrors({});
    setFormError(null);
    setCreated(null);
  }

  if (created) {
    return (
      <Card className="bg-secondary-background" role="status">
        <CardHeader>
          <CardTitle className="font-display text-xl">
            {created.name} ({created.code}) was created
          </CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <p>
            Next, create an airline moderator account for it. The moderator manages the flights and policies and adds
            the airline logo from the airline profile.
          </p>
          {created.id && <p className="text-sm [overflow-wrap:anywhere]">Airline id: {created.id}</p>}
          <div className="flex flex-wrap gap-3">
            <Link href="/admin/system/moderators/new" className={buttonVariants()}>
              Create an airline moderator
            </Link>
            <Button type="button" variant="secondary" onClick={startAgain}>
              Create another airline
            </Button>
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <form noValidate onSubmit={handleSubmit} className="flex flex-col gap-6" aria-busy={saving || undefined}>
      <FormField
        name="name"
        label="Airline name"
        required
        errors={errors}
        hint={`${values.name.length}/${NAME_MAX_LENGTH} characters`}
      >
        {(props) => (
          <Input
            {...props}
            value={values.name}
            maxLength={NAME_MAX_LENGTH}
            autoComplete="off"
            placeholder="e.g. EgyptAir"
            disabled={saving}
            onChange={(event) => set("name", event.target.value)}
          />
        )}
      </FormField>

      <FormField
        name="code"
        label="Airline code"
        required
        errors={errors}
        hint="2 or 3 letters or digits. It is the start of the airline's flight numbers."
        className="sm:max-w-xs"
      >
        {(props) => (
          <Input
            {...props}
            value={values.code}
            maxLength={3}
            autoComplete="off"
            placeholder="e.g. MS"
            disabled={saving}
            onChange={(event) => set("code", event.target.value.toUpperCase())}
          />
        )}
      </FormField>

      <FormField
        name="description"
        label="Description"
        errors={errors}
        hint={`${values.description.length}/${DESCRIPTION_MAX_LENGTH} characters`}
      >
        {(props) => (
          <textarea
            {...props}
            className={textareaClass}
            value={values.description}
            maxLength={DESCRIPTION_MAX_LENGTH}
            placeholder="A short line about the airline"
            disabled={saving}
            onChange={(event) => set("description", event.target.value)}
          />
        )}
      </FormField>

      <p className="text-sm">
        The logo (JPG or PNG, up to 5 MB) is added by the airline&apos;s moderator from the airline profile, after the
        airline is created.
      </p>

      {formError && (
        <p role="alert" className="text-sm font-heading text-main">
          {formError}
        </p>
      )}

      <div className="flex flex-wrap gap-3">
        <Button type="submit" disabled={saving}>
          {saving ? (
            <>
              <Spinner /> Creating…
            </>
          ) : (
            "Create airline"
          )}
        </Button>
        <Link href="/admin/system" className={buttonVariants({ variant: "neutral" })}>
          Cancel
        </Link>
      </div>
    </form>
  );
}
