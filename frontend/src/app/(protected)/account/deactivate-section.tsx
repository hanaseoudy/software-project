"use client";

// ACC-6 (ACC-12): the danger zone of /account. A registered user deactivates their own account:
//   DELETE /api/users/me  { password }  ->  200 { message: "Account deactivated" } and both cookies cleared
//   400 password missing or incorrect · 403 admins and moderators · 409 upcoming Confirmed bookings
// The password is typed on the card, then the shared ConfirmDialog asks for the confirmation (GEN-03).
// A missing or wrong password and the 409 are shown on the card, so the dialog closes; other errors
// stay in the dialog for a retry. On success the session is gone, so the whole app reloads on the home page.

import { useState } from "react";

import { useCurrentUser } from "@/components/auth";
import { ConfirmDialog } from "@/components/dialogs";
import { FormField } from "@/components/forms";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { apiFetch, isApiError, type FieldErrors } from "@/lib/api";

export interface DeactivateSectionProps {
  /** Leaves the page after deactivating; a full reload so no logged-in state is left. Replaced in tests. */
  navigate?: (url: string) => void;
}

export function DeactivateSection({ navigate = (url) => window.location.assign(url) }: DeactivateSectionProps) {
  const { user } = useCurrentUser();
  const [password, setPassword] = useState("");
  const [errors, setErrors] = useState<FieldErrors>({});
  const [blocked, setBlocked] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  // ACC-12: registered users only; the backend also refuses admins and moderators (403).
  if (user?.role !== "user") return null;

  async function deactivate() {
    setBlocked(null);
    if (!password) {
      setErrors({ password: ["Enter your password to confirm."] });
      return;
    }
    setErrors({});
    try {
      await apiFetch("/users/me", { method: "DELETE", json: { password } });
    } catch (error) {
      if (isApiError(error) && error.status === 400 && Object.keys(error.fieldErrors).length > 0) {
        setErrors(error.fieldErrors);
        return;
      }
      if (isApiError(error) && (error.status === 409 || error.status === 403)) {
        setBlocked(error.message);
        return;
      }
      throw error;
    }
    setDone(true);
    navigate("/");
  }

  return (
    <Card className="border-main">
      <CardHeader>
        <h2 className="font-display text-xl font-heading leading-none">Deactivate account</h2>
        <CardDescription>
          You won&apos;t be able to log in again. Your posts and public itineraries will be hidden, and your comments
          and reviews will show as &quot;Deleted user&quot;. You can&apos;t deactivate while you have upcoming confirmed
          bookings.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {done ? (
          <p role="status" className="font-heading">
            Your account was deactivated. Taking you to the home page…
          </p>
        ) : (
          <>
            {blocked && (
              <p role="alert" className="text-sm font-heading text-main">
                {blocked}
              </p>
            )}
            {/* Tells password managers which account this password belongs to. */}
            <input type="text" name="username" autoComplete="username" value={user.email} readOnly hidden />
            <FormField name="password" label="Your password" hint="Needed to confirm that it's you." required errors={errors}>
              {(props) => (
                <Input
                  {...props}
                  type="password"
                  autoComplete="current-password"
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                />
              )}
            </FormField>
            <div>
              <ConfirmDialog
                trigger={<Button variant="secondary">Deactivate account</Button>}
                title="Deactivate your account?"
                description="This can't be undone from your account. You will be logged out and won't be able to log in again."
                confirmLabel="Deactivate my account"
                pendingLabel="Deactivating…"
                onConfirm={deactivate}
              />
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}
