"use client";

// FLT-10 (FLT-01, GEN-08): the airline moderator edits their airline's profile.
//   GET   /api/airlines/:id        the profile (name, code, description, logoUrl)
//   PATCH /api/airlines/:id        name, code and description
//   POST  /api/airlines/:id/logo   the logo: one JPG or PNG file, max 5 MB (field "file");
//                                  a new logo replaces the old one (1 logo per airline)
// The airline is the moderator's own: the id is providerId from GET /api/auth/me, and the
// backend checks the assignment too (403 otherwise). The client checks are the admin create
// form's (UX only, GEN-13); backend field errors are shown next to each field (GEN-02).

import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from "react";

import { useCurrentUser } from "@/components/auth";
import { ErrorState, LoadingState, Spinner, useToast } from "@/components/feedback";
import { FormField } from "@/components/forms";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { apiFetch, isApiError, type FieldErrors } from "@/lib/api";
import { IMAGE_LIMITS, validateImageFiles } from "@/lib/image-validation";

import {
  DESCRIPTION_MAX_LENGTH,
  NAME_MAX_LENGTH,
  validateAirline,
  type AirlineValues,
} from "../../admin/system/airlines/new/create-airline-form";

interface AirlineData {
  _id: string;
  name: string;
  code: string;
  description?: string;
  logoUrl?: string | null;
}

export function toValues(airline: AirlineData): AirlineValues {
  return { name: airline.name, code: airline.code, description: airline.description ?? "" };
}

/** The PATCH /api/airlines/:id body. An empty description clears it. */
export function toPatchBody(values: AirlineValues) {
  return {
    name: values.name.trim(),
    code: values.code.trim().toUpperCase(),
    description: values.description.trim(),
  };
}

const textareaClass =
  "flex min-h-20 w-full rounded-base border-2 border-border bg-secondary-background px-3 py-2 text-sm font-base text-foreground placeholder:text-foreground/50 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:cursor-not-allowed disabled:opacity-50";

export function AirlineProfile() {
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
  return <Loader airlineId={airlineId} />;
}

function Loader({ airlineId }: { airlineId: string }) {
  const [airline, setAirline] = useState<AirlineData | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    apiFetch<AirlineData>(`/airlines/${encodeURIComponent(airlineId)}`)
      .then((result) => !cancelled && setAirline(result))
      .catch((cause) => !cancelled && setError(cause ?? new Error("failed")));
    return () => {
      cancelled = true;
    };
  }, [airlineId, attempt]);

  if (error) {
    return (
      <ErrorState
        error={error}
        backHref="/airline"
        onRetry={() => {
          setError(null);
          setAttempt((n) => n + 1);
        }}
      />
    );
  }
  if (!airline) return <LoadingState label="Loading your airline" />;
  return <Editor airline={airline} airlineId={airlineId} />;
}

/** GEN-08: one logo per airline; choosing a file uploads it at once and replaces the current logo. */
function LogoCard({ airlineId, name, logoUrl, onUploaded }: {
  airlineId: string;
  name: string;
  logoUrl: string | null;
  onUploaded: (logoUrl: string | null) => void;
}) {
  const toast = useToast();
  const inputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [logoError, setLogoError] = useState<string | null>(null);

  async function handleChange(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files ?? []);
    event.target.value = ""; // lets the user pick the same file again
    if (files.length === 0) return;
    // Replacing the logo: the current one does not count towards the limit of 1.
    const { valid, errors } = validateImageFiles(files.slice(0, 1), 0, IMAGE_LIMITS.airlineLogo);
    setLogoError(errors.length > 0 ? errors.join(" ") : null);
    if (valid.length === 0) return;

    setUploading(true);
    try {
      const body = new FormData();
      body.append("file", valid[0]);
      const saved = await apiFetch<AirlineData>(`/airlines/${encodeURIComponent(airlineId)}/logo`, {
        method: "POST",
        body,
      });
      onUploaded(saved.logoUrl ?? null);
      toast.success("Logo uploaded");
    } catch (error) {
      setLogoError(isApiError(error) ? error.message : "Upload failed. Please try again.");
    } finally {
      setUploading(false);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="font-display text-xl">Logo</CardTitle>
        <CardDescription>One logo, JPG or PNG, up to 5 MB. A new logo replaces the current one.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col items-start gap-4">
        {logoUrl ? (
          // Uploaded images come from /api/uploads (proxied); next/image would need remote config.
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={logoUrl}
            alt={`${name} logo`}
            className="h-24 w-24 rounded-base border-2 border-border bg-background object-contain p-1"
          />
        ) : (
          <p className="text-sm">No logo yet.</p>
        )}
        <input
          ref={inputRef}
          type="file"
          accept="image/jpeg,image/png"
          onChange={handleChange}
          className="hidden"
          aria-label="Logo file"
        />
        <Button type="button" onClick={() => inputRef.current?.click()} disabled={uploading}>
          {uploading && <Spinner />}
          {uploading ? "Uploading…" : logoUrl ? "Replace logo" : "Upload logo"}
        </Button>
        {logoError && (
          <p role="alert" className="text-sm font-heading text-main">
            {logoError}
          </p>
        )}
      </CardContent>
    </Card>
  );
}

function Editor({ airline, airlineId }: { airline: AirlineData; airlineId: string }) {
  const toast = useToast();
  const [values, setValues] = useState<AirlineValues>(() => toValues(airline));
  const [logoUrl, setLogoUrl] = useState<string | null>(airline.logoUrl ?? null);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  function set<K extends keyof AirlineValues>(key: K, value: AirlineValues[K]) {
    setValues((current) => ({ ...current, [key]: value }));
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);
    const clientErrors = validateAirline(values);
    setErrors(clientErrors);
    if (Object.keys(clientErrors).length > 0) return;

    setSaving(true);
    try {
      const saved = await apiFetch<AirlineData>(`/airlines/${encodeURIComponent(airlineId)}`, {
        method: "PATCH",
        json: toPatchBody(values),
      });
      setValues(toValues({ ...airline, ...saved }));
      toast.success("Airline profile saved");
    } catch (error) {
      if (isApiError(error) && Object.keys(error.fieldErrors).length > 0) {
        setErrors(error.fieldErrors);
        const shown = ["name", "code", "description"];
        const other = Object.entries(error.fieldErrors)
          .filter(([key]) => !shown.includes(key))
          .flatMap(([, messages]) => messages);
        if (other.length > 0) setFormError(other.join(" "));
      } else {
        // e.g. 409 "Another airline already uses this name or code", 403 not your airline.
        setFormError(isApiError(error) ? error.message : "We couldn't save the profile. Please try again.");
      }
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <LogoCard airlineId={airlineId} name={values.name || airline.name} logoUrl={logoUrl} onUploaded={setLogoUrl} />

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
              disabled={saving}
              onChange={(event) => set("name", event.target.value)}
            />
          )}
        </FormField>

        <FormField name="code" label="Airline code" required errors={errors} hint="2 or 3 letters or digits, for example MS">
          {(props) => (
            <Input
              {...props}
              value={values.code}
              maxLength={3}
              autoComplete="off"
              disabled={saving}
              onChange={(event) => set("code", event.target.value.toUpperCase())}
            />
          )}
        </FormField>

        <FormField
          name="description"
          label="Description"
          errors={errors}
          hint={`Optional, ${values.description.length}/${DESCRIPTION_MAX_LENGTH} characters`}
        >
          {(props) => (
            <textarea
              {...props}
              value={values.description}
              maxLength={DESCRIPTION_MAX_LENGTH}
              disabled={saving}
              className={textareaClass}
              onChange={(event) => set("description", event.target.value)}
            />
          )}
        </FormField>

        {formError && (
          <p role="alert" className="font-heading text-main">
            {formError}
          </p>
        )}

        <Button type="submit" disabled={saving} className="self-start">
          {saving && <Spinner />}
          {saving ? "Saving…" : "Save profile"}
        </Button>
      </form>
    </>
  );
}
