"use client";

// ACC-07 (planning ID ACC-14): the person sets a new password with the token from the reset
// email (?token=, read by the page).
//   POST /api/auth/reset-password  { token, newPassword }  ->  200 { message }
// The checks below mirror ResetPasswordWithTokenDto (UX only, GEN-13): at least 8
// characters, at most 72 bytes, at least one letter and one digit. The backend stays the
// authority: its field errors show next to the field (GEN-02), and a wrong, used or
// expired link comes back as a plain 400 message.

import Link from "next/link";
import { useState, type FormEvent } from "react";

import { Spinner } from "@/components/feedback";
import { FormField } from "@/components/forms";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { apiFetch, isApiError, type FieldErrors } from "@/lib/api";

export const PASSWORD_MIN_LENGTH = 8;
export const PASSWORD_MAX_BYTES = 72;
const FALLBACK_MESSAGE = "Password reset. You can now log in with your new password.";

/** The length in UTF-8 bytes, like the backend's IsByteLength (a character can take 1 to 4 bytes). */
function utf8Length(value: string): number {
  let bytes = 0;
  for (const char of value) {
    const code = char.codePointAt(0) ?? 0;
    bytes += code < 0x80 ? 1 : code < 0x800 ? 2 : code < 0x10000 ? 3 : 4;
  }
  return bytes;
}

/** The checks ResetPasswordWithTokenDto also makes, plus "type it twice" (UX only). */
export function validatePassword(password: string, confirm: string): FieldErrors {
  const errors: FieldErrors = {};
  if (!password) errors.newPassword = ["Enter a new password."];
  else if (password.length < PASSWORD_MIN_LENGTH) {
    errors.newPassword = [`Password must be at least ${PASSWORD_MIN_LENGTH} characters.`];
  } else if (utf8Length(password) > PASSWORD_MAX_BYTES) {
    errors.newPassword = [`Password must be at most ${PASSWORD_MAX_BYTES} bytes.`];
  } else if (!/[A-Za-z]/.test(password) || !/\d/.test(password)) {
    errors.newPassword = ["Password must contain at least one letter and one digit."];
  }
  if (!errors.newPassword && confirm !== password) errors.confirmPassword = ["The two passwords do not match."];
  return errors;
}

export function ResetPasswordForm({ token }: { token: string }) {
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [doneMessage, setDoneMessage] = useState<string | null>(null);

  if (!token) {
    return (
      <Card>
        <CardHeader>
          <h1 className="font-display text-2xl font-heading leading-none">This link is not complete</h1>
          <CardDescription>
            The reset link has no token. Open the link from your email again, or ask for a new one.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Link href="/forgot-password" className={buttonVariants()}>
            Ask for a new link
          </Link>
        </CardContent>
      </Card>
    );
  }

  if (doneMessage) {
    return (
      <Card role="status">
        <CardHeader>
          <h1 className="font-display text-2xl font-heading leading-none">Password changed</h1>
          <CardDescription>{doneMessage}</CardDescription>
        </CardHeader>
        <CardContent>
          <Link href="/login" className={buttonVariants()}>
            Go to login
          </Link>
        </CardContent>
      </Card>
    );
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    setFormError(null);
    const clientErrors = validatePassword(password, confirm);
    setErrors(clientErrors);
    if (Object.keys(clientErrors).length > 0) return;

    setSaving(true);
    try {
      const result = await apiFetch<{ message?: string }>("/auth/reset-password", {
        method: "POST",
        json: { token, newPassword: password },
      });
      setDoneMessage(result?.message || FALLBACK_MESSAGE);
    } catch (error) {
      if (isApiError(error) && Object.keys(error.fieldErrors).length > 0) {
        // A bad token has no field of its own on this page: show it above the buttons.
        const { token: tokenErrors, ...rest } = error.fieldErrors;
        setErrors(rest);
        if (tokenErrors?.length) setFormError(tokenErrors[0]);
      } else {
        setFormError(isApiError(error) ? error.message : "We couldn't change the password. Please try again.");
      }
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card>
      <CardHeader>
        <h1 className="font-display text-2xl font-heading leading-none">Choose a new password</h1>
        <CardDescription>
          Use at least {PASSWORD_MIN_LENGTH} characters with at least one letter and one digit.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form noValidate onSubmit={handleSubmit} className="flex flex-col gap-6" aria-busy={saving || undefined}>
          <FormField name="newPassword" label="New password" required errors={errors}>
            {(props) => (
              <Input
                {...props}
                type="password"
                autoComplete="new-password"
                value={password}
                disabled={saving}
                onChange={(event) => setPassword(event.target.value)}
              />
            )}
          </FormField>
          <FormField name="confirmPassword" label="Confirm new password" required errors={errors}>
            {(props) => (
              <Input
                {...props}
                type="password"
                autoComplete="new-password"
                value={confirm}
                disabled={saving}
                onChange={(event) => setConfirm(event.target.value)}
              />
            )}
          </FormField>

          {formError && (
            <p role="alert" className="text-sm font-heading text-main">
              {formError}{" "}
              <Link href="/forgot-password" className="underline">
                Ask for a new link
              </Link>
            </p>
          )}

          <div className="flex flex-wrap gap-3">
            <Button type="submit" disabled={saving}>
              {saving && <Spinner />}
              Change password
            </Button>
            <Link href="/login" className={buttonVariants({ variant: "secondary" })}>
              Back to login
            </Link>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
