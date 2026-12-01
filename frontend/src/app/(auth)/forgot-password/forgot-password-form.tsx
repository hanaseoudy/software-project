"use client";

// ACC-07 (planning ID ACC-13): the guest enters an email and asks for a reset link.
//   POST /api/auth/forgot-password  { email }  ->  200 { message }
// The backend gives the same answer for every valid email, registered or not, so this
// page shows that answer as it is and never says whether an account exists.
// The client check only mirrors ForgotPasswordDto (UX only, GEN-13); the backend's
// field errors are shown next to the field (GEN-02).

import Link from "next/link";
import { useState, type FormEvent } from "react";

import { Spinner } from "@/components/feedback";
import { FormField } from "@/components/forms";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { apiFetch, isApiError, type FieldErrors } from "@/lib/api";

interface ForgotPasswordResponse {
  message: string;
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const FALLBACK_MESSAGE = "If an account exists for this email, a password reset link has been sent.";

/** The check ForgotPasswordDto also makes (`IsEmail`), so the guest sees it before sending. */
export function validateEmail(raw: string): FieldErrors {
  const email = raw.trim();
  if (!email) return { email: ["Enter your email address."] };
  if (!EMAIL_PATTERN.test(email)) return { email: ["Enter a valid email address, for example name@example.com."] };
  return {};
}

export function ForgotPasswordForm() {
  const [email, setEmail] = useState("");
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState<{ email: string; message: string } | null>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);
    const clientErrors = validateEmail(email);
    setErrors(clientErrors);
    if (Object.keys(clientErrors).length > 0) return;

    const trimmed = email.trim();
    setSending(true);
    try {
      const result = await apiFetch<ForgotPasswordResponse>("/auth/forgot-password", {
        method: "POST",
        json: { email: trimmed },
      });
      setSent({ email: trimmed, message: result?.message || FALLBACK_MESSAGE });
    } catch (error) {
      if (isApiError(error) && Object.keys(error.fieldErrors).length > 0) {
        setErrors(error.fieldErrors);
      } else if (isApiError(error)) {
        setFormError(error.message);
      } else {
        setFormError("We couldn't send the request. Please try again.");
      }
    } finally {
      setSending(false);
    }
  }

  if (sent) {
    return (
      <Card>
        <CardHeader>
          <h1 className="font-display text-2xl font-heading leading-none">Check your email</h1>
          <CardDescription>{sent.message}</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-6">
          <p className="text-sm [overflow-wrap:anywhere]">
            We used <span className="font-heading">{sent.email}</span>. The link works once and expires after 30 minutes.
            Look in your spam folder if it does not arrive.
          </p>
          <div className="flex flex-wrap gap-3">
            <Link href="/login" className={buttonVariants()}>
              Back to login
            </Link>
            <Button
              type="button"
              variant="secondary"
              onClick={() => {
                setSent(null);
                setErrors({});
              }}
            >
              Use a different email
            </Button>
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader>
        <h1 className="font-display text-2xl font-heading leading-none">Forgot your password?</h1>
        <CardDescription>Enter your email and we will send you a link to choose a new password.</CardDescription>
      </CardHeader>
      <CardContent>
        <form noValidate onSubmit={handleSubmit} className="flex flex-col gap-6" aria-busy={sending || undefined}>
          <FormField name="email" label="Email" required errors={errors}>
            {(props) => (
              <Input
                {...props}
                type="email"
                inputMode="email"
                autoComplete="email"
                value={email}
                disabled={sending}
                onChange={(event) => setEmail(event.target.value)}
              />
            )}
          </FormField>

          {formError && (
            <p role="alert" className="text-sm font-heading text-main">
              {formError}
            </p>
          )}

          <div className="flex flex-wrap gap-3">
            <Button type="submit" disabled={sending}>
              {sending && <Spinner />}
              Send reset link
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
