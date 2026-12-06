"use client";

// ACC-7 row actions for one account (admins only; the backend refuses all of them for an admin
// account, so they aren't shown there):
//   suspend    PATCH /api/admin/accounts/:id/suspend     (active accounts, ACC-15 / ACC-16)
//   reactivate PATCH /api/admin/accounts/:id/reactivate  (suspended accounts)
//   reset      POST  /api/admin/users/:id/reset-password { temporaryPassword }  (ACC-07a)
// Suspend asks for confirmation first (GEN-03). After a change the server page is refreshed,
// so the list shows the new status. Reset opens a small form: the admin types the password.

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";

import { ConfirmDialog } from "@/components/dialogs";
import { Spinner, useToast } from "@/components/feedback";
import { FormField } from "@/components/forms";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { apiFetch, isApiError, type FieldErrors } from "@/lib/api";

import type { AdminAccount } from "./account-types";

function utf8Bytes(text: string): number {
  let bytes = 0;
  for (const char of text) {
    const code = char.codePointAt(0)!;
    bytes += code < 0x80 ? 1 : code < 0x800 ? 2 : code < 0x10000 ? 3 : 4;
  }
  return bytes;
}

/** Mirrors ResetPasswordDto (GEN-13: UX only). */
export function validateTemporaryPassword(password: string): FieldErrors {
  if (!password) return { temporaryPassword: ["Enter a temporary password."] };
  const rules: string[] = [];
  if (password.length < 8) rules.push("Password must be at least 8 characters");
  if (utf8Bytes(password) > 72) rules.push("Password must be at most 72 bytes");
  if (!/[A-Za-z]/.test(password) || !/\d/.test(password)) rules.push("Password must contain at least one letter and one digit");
  return rules.length ? { temporaryPassword: rules } : {};
}

export function AccountActions({ account }: { account: AdminAccount }) {
  const router = useRouter();
  const toast = useToast();
  const [resetOpen, setResetOpen] = useState(false);
  const [reactivating, setReactivating] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const name = `${account.firstName} ${account.lastName}`.trim();

  if (account.role === "admin") {
    return <p className="text-sm">Admin accounts can&apos;t be changed here.</p>;
  }

  async function suspend() {
    await apiFetch(`/admin/accounts/${encodeURIComponent(account.id)}/suspend`, { method: "PATCH" });
    toast.success(`${name} was suspended.`);
    router.refresh();
  }

  async function reactivate() {
    if (reactivating) return;
    setActionError(null);
    setReactivating(true);
    try {
      await apiFetch(`/admin/accounts/${encodeURIComponent(account.id)}/reactivate`, { method: "PATCH" });
      toast.success(`${name} was reactivated.`);
      router.refresh();
    } catch (error) {
      setActionError(isApiError(error) ? error.message : "We couldn't reactivate this account. Please try again.");
    } finally {
      setReactivating(false);
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap gap-2">
        {account.status === "active" && (
          <ConfirmDialog
            trigger={<Button size="sm" variant="secondary">Suspend</Button>}
            title={`Suspend ${name}?`}
            description="They will be logged out and won't be able to log in until you reactivate the account. Their bookings stay valid."
            confirmLabel="Suspend account"
            pendingLabel="Suspending…"
            onConfirm={suspend}
          />
        )}
        {account.status === "suspended" && (
          <Button size="sm" variant="secondary" disabled={reactivating} onClick={() => void reactivate()}>
            {reactivating && <Spinner />}
            {reactivating ? "Reactivating…" : "Reactivate"}
          </Button>
        )}
        {!resetOpen && (
          <Button size="sm" variant="secondary" onClick={() => setResetOpen(true)}>
            Reset password
          </Button>
        )}
      </div>
      {actionError && (
        <p role="alert" className="text-sm font-heading text-main">
          {actionError}
        </p>
      )}
      {resetOpen && <ResetPasswordForm account={account} name={name} onClose={() => setResetOpen(false)} />}
    </div>
  );
}

function ResetPasswordForm({ account, name, onClose }: { account: AdminAccount; name: string; onClose: () => void }) {
  const toast = useToast();
  const [password, setPassword] = useState("");
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    setFormError(null);
    const clientErrors = validateTemporaryPassword(password);
    setErrors(clientErrors);
    if (Object.keys(clientErrors).length > 0) return;

    setSaving(true);
    try {
      await apiFetch(`/admin/users/${encodeURIComponent(account.id)}/reset-password`, {
        method: "POST",
        json: { temporaryPassword: password },
      });
      toast.success(`Temporary password set. ${name} must choose a new password at the next login.`);
      onClose();
    } catch (error) {
      if (isApiError(error) && Object.keys(error.fieldErrors).length > 0) {
        setErrors(error.fieldErrors);
      } else {
        setFormError(isApiError(error) ? error.message : "We couldn't reset the password. Please try again.");
      }
    } finally {
      setSaving(false);
    }
  }

  return (
    <form
      noValidate
      onSubmit={handleSubmit}
      aria-label={`Reset password for ${name}`}
      className="flex flex-col gap-3 rounded-base border-2 border-border bg-background p-3"
      aria-busy={saving || undefined}
    >
      {formError && (
        <p role="alert" className="text-sm font-heading text-main [overflow-wrap:anywhere]">
          {formError}
        </p>
      )}
      {/* Tells the browser's password manager which account this password is for, so it
          doesn't offer to save it as the admin's own password. */}
      <input type="text" name="username" autoComplete="username" value={account.email} readOnly hidden />
      <FormField
        name="temporaryPassword"
        label="Temporary password"
        required
        errors={errors}
        hint="At least 8 characters, with a letter and a digit. Give it to the account owner yourself."
      >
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
      <div className="flex flex-wrap gap-2">
        <Button type="submit" size="sm" disabled={saving}>
          {saving && <Spinner />}
          {saving ? "Saving…" : "Set temporary password"}
        </Button>
        <Button type="button" size="sm" variant="neutral" disabled={saving} onClick={onClose}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
