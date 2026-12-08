"use client";

// ACC-3 (ACC-07a, ACC-13): set a new password.
//   PATCH /api/auth/change-password  { currentPassword, newPassword }  ->  200 { message: "Password changed" }
//   400 field errors: currentPassword "Current password is incorrect",
//                     newPassword "New password must be different from the current password" or a rule message
// Forced mode: an admin created the account or reset its password (mustChangePassword), so the
// account must choose its own password before it can use the rest of the site. The same page also
// works for a normal password change from the navbar. After saving, the auth context is reloaded
// (mustChangePassword is now false) and the user goes to ?returnTo= (safe, local) or their home page.
// ACC-5 (ACC-08): variant="section" is the same form as a section of /account: after saving it stays
// on the page and clears the fields (the backend keeps this session and logs out the other ones).

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";

import { useCurrentUser } from "@/components/auth";
import { Spinner, useToast } from "@/components/feedback";
import { FormField } from "@/components/forms";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { apiFetch, isApiError, type FieldErrors } from "@/lib/api";
import { homeFor, safeReturnTo } from "@/lib/auth/navigation";

export interface ChangePasswordValues {
  currentPassword: string;
  newPassword: string;
  confirmPassword: string;
}

const EMPTY: ChangePasswordValues = { currentPassword: "", newPassword: "", confirmPassword: "" };
const PASSWORD_RULES = "At least 8 characters, with at least one letter and one digit.";

/** UTF-8 size in bytes, the unit the backend's 72-byte bcrypt limit uses. */
function utf8Bytes(text: string): number {
  let bytes = 0;
  for (const character of text) {
    const code = character.codePointAt(0) ?? 0;
    bytes += code < 0x80 ? 1 : code < 0x800 ? 2 : code < 0x10000 ? 3 : 4;
  }
  return bytes;
}

/** Mirrors ChangePasswordDto (GEN-13: UX only; the backend checks again). */
export function validateChangePassword({ currentPassword, newPassword, confirmPassword }: ChangePasswordValues): FieldErrors {
  const errors: FieldErrors = {};
  if (!currentPassword) errors.currentPassword = ["Enter your current password."];

  const rules: string[] = [];
  if (newPassword.length < 8) rules.push("Password must be at least 8 characters");
  if (utf8Bytes(newPassword) > 72) rules.push("Password must be at most 72 bytes");
  if (!/[A-Za-z]/.test(newPassword) || !/\d/.test(newPassword)) rules.push("Password must contain at least one letter and one digit");
  if (!newPassword) errors.newPassword = ["Enter a new password."];
  else if (rules.length) errors.newPassword = rules;
  else if (currentPassword && newPassword === currentPassword) {
    errors.newPassword = ["New password must be different from the current password"];
  }

  if (!confirmPassword) errors.confirmPassword = ["Enter the new password again."];
  else if (confirmPassword !== newPassword) errors.confirmPassword = ["The passwords do not match."];
  return errors;
}

export interface ChangePasswordFormProps {
  /** "page" (default): /change-password, goes on after saving. "section": a card on /account, stays there. */
  variant?: "page" | "section";
}

export function ChangePasswordForm({ variant = "page" }: ChangePasswordFormProps = {}) {
  const { user, reload } = useCurrentUser();
  const router = useRouter();
  const toast = useToast();
  const [values, setValues] = useState<ChangePasswordValues>(EMPTY);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [done, setDone] = useState(false);
  const busy = saving || done;
  const section = variant === "section";
  const forced = !section && Boolean(user?.mustChangePassword);

  function update(field: keyof ChangePasswordValues, value: string) {
    setValues(current => ({ ...current, [field]: value }));
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setFormError(null);
    const clientErrors = validateChangePassword(values);
    setErrors(clientErrors);
    if (Object.keys(clientErrors).length > 0) return;

    setSaving(true);
    try {
      await apiFetch("/auth/change-password", {
        method: "PATCH",
        json: { currentPassword: values.currentPassword, newPassword: values.newPassword },
      });
      if (section) {
        setValues(EMPTY);
        setErrors({});
        toast.success("Password changed. You are still logged in here; your other sessions were logged out.");
        return;
      }
      setDone(true);
      // Refresh the shared identity first, so no page still sees mustChangePassword = true.
      const updated = await reload();
      toast.success("Password changed.");
      const returnTo = new URLSearchParams(window.location.search).get("returnTo");
      router.replace(safeReturnTo(returnTo, updated ? homeFor(updated) : "/"));
    } catch (error) {
      if (isApiError(error) && error.status === 400 && Object.keys(error.fieldErrors).length > 0) {
        setErrors(error.fieldErrors);
      } else {
        setFormError(isApiError(error) ? error.message : "We couldn't change your password. Please try again.");
      }
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card>
      <CardHeader>
        {section ? (
          <h2 className="font-display text-xl font-heading leading-none">Change password</h2>
        ) : (
          <h1 className="font-display text-2xl font-heading leading-none">
            {forced ? "Set a new password" : "Change your password"}
          </h1>
        )}
        <CardDescription>
          {forced
            ? "Your password was set by an administrator. Choose your own password before you continue."
            : "Enter your current password, then choose a new one."}
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form noValidate onSubmit={handleSubmit} className="flex flex-col gap-6" aria-busy={busy || undefined}>
          {formError && (
            <p role="alert" className="text-sm font-heading text-main">
              {formError}
            </p>
          )}

          {/* Tells password managers whose password this is, so the new one is saved for this account. */}
          <input type="text" name="username" autoComplete="username" value={user?.email ?? ""} readOnly hidden />

          <FormField
            name="currentPassword"
            label={forced ? "Temporary password" : "Current password"}
            hint={forced ? "The password you just logged in with." : undefined}
            required
            errors={errors}
          >
            {props => (
              <Input
                {...props}
                type="password"
                autoComplete="current-password"
                value={values.currentPassword}
                disabled={busy}
                onChange={event => update("currentPassword", event.target.value)}
              />
            )}
          </FormField>

          <FormField name="newPassword" label="New password" hint={PASSWORD_RULES} required errors={errors}>
            {props => (
              <Input
                {...props}
                type="password"
                autoComplete="new-password"
                value={values.newPassword}
                disabled={busy}
                onChange={event => update("newPassword", event.target.value)}
              />
            )}
          </FormField>

          <FormField name="confirmPassword" label="Confirm new password" required errors={errors}>
            {props => (
              <Input
                {...props}
                type="password"
                autoComplete="new-password"
                value={values.confirmPassword}
                disabled={busy}
                onChange={event => update("confirmPassword", event.target.value)}
              />
            )}
          </FormField>

          <Button type="submit" disabled={busy}>
            {busy && <Spinner />}
            {done ? "Password changed…" : "Save new password"}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}