"use client";

// ACC-1 (ACC-01, ACC-18): a guest creates a registered-user account.
//   POST /api/auth/register  { firstName, lastName, email, password, acceptTerms }
//   201 { id, firstName, lastName, email, role: "user" }
//   400 { message: "Validation failed", errors: { field: [...] } }
//   409 { message: "Validation failed", errors: { email: ["Email is already registered"] } }
// There is no role choice: every new account is a registered user (ACC-18, admins are seeded).
// Registering does not log the user in, so the success view links to /login.

import Link from "next/link";
import { useState, type FormEvent } from "react";

import { Spinner } from "@/components/feedback";
import { FormField } from "@/components/forms";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { apiFetch, isApiError, type FieldErrors } from "@/lib/api";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const TERMS_MESSAGE = "You must accept the terms and privacy policy";

export interface RegisterValues {
  firstName: string;
  lastName: string;
  email: string;
  password: string;
  acceptTerms: boolean;
}

interface RegisteredUser {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  role: string;
}

function utf8Bytes(text: string): number {
  let bytes = 0;
  for (const char of text) {
    const code = char.codePointAt(0)!;
    bytes += code < 0x80 ? 1 : code < 0x800 ? 2 : code < 0x10000 ? 3 : 4;
  }
  return bytes;
}

/** Mirrors RegisterDto so the user sees problems before sending (GEN-13: UX only). */
export function validateRegister({ firstName, lastName, email, password, acceptTerms }: RegisterValues): FieldErrors {
  const errors: FieldErrors = {};
  if (!firstName.trim()) errors.firstName = ["Enter your first name."];
  if (!lastName.trim()) errors.lastName = ["Enter your last name."];
  const trimmedEmail = email.trim();
  if (!trimmedEmail) errors.email = ["Enter your email address."];
  else if (!EMAIL_PATTERN.test(trimmedEmail)) errors.email = ["Enter a valid email address, for example name@example.com."];
  if (!password) {
    errors.password = ["Enter a password."];
  } else {
    const rules: string[] = [];
    if (password.length < 8) rules.push("Password must be at least 8 characters");
    if (utf8Bytes(password) > 72) rules.push("Password must be at most 72 bytes");
    if (!/[A-Za-z]/.test(password) || !/\d/.test(password)) rules.push("Password must contain at least one letter and one digit");
    if (rules.length) errors.password = rules;
  }
  if (!acceptTerms) errors.acceptTerms = [TERMS_MESSAGE];
  return errors;
}

export function RegisterForm() {
  const [values, setValues] = useState<RegisterValues>({
    firstName: "", lastName: "", email: "", password: "", acceptTerms: false,
  });
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [registered, setRegistered] = useState<RegisteredUser | null>(null);

  function update<K extends keyof RegisterValues>(field: K, value: RegisterValues[K]) {
    setValues(current => ({ ...current, [field]: value }));
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (sending) return;
    setFormError(null);
    const clientErrors = validateRegister(values);
    setErrors(clientErrors);
    if (Object.keys(clientErrors).length > 0) return;

    setSending(true);
    try {
      const user = await apiFetch<RegisteredUser>("/auth/register", {
        method: "POST",
        json: {
          firstName: values.firstName.trim(),
          lastName: values.lastName.trim(),
          email: values.email.trim(),
          password: values.password,
          acceptTerms: values.acceptTerms,
        },
        authRedirect: false,
      });
      setRegistered(user);
    } catch (error) {
      if (isApiError(error) && Object.keys(error.fieldErrors).length > 0) {
        setErrors(error.fieldErrors);
      } else {
        setFormError(isApiError(error) ? error.message : "We couldn't create your account. Please try again.");
      }
    } finally {
      setSending(false);
    }
  }

  if (registered) {
    return (
      <Card>
        <CardHeader>
          <h1 className="font-display text-2xl font-heading leading-none">Account created</h1>
          <CardDescription>Welcome, {registered.firstName}!</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-6">
          <p role="status" className="[overflow-wrap:anywhere]">
            We sent a verification link to <span className="font-heading">{registered.email}</span>. Open it to
            verify your email address before you book. You can log in now.
          </p>
          <Link href="/login" className={buttonVariants()}>
            Go to login
          </Link>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader>
        <h1 className="font-display text-2xl font-heading leading-none">Create an account</h1>
        <CardDescription>Sign up to book flights and hotels and plan your trips.</CardDescription>
      </CardHeader>
      <CardContent>
        <form noValidate onSubmit={handleSubmit} className="flex flex-col gap-6" aria-busy={sending || undefined}>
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
                  disabled={sending}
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
                  disabled={sending}
                  onChange={event => update("lastName", event.target.value)}
                />
              )}
            </FormField>
          </div>

          <FormField name="email" label="Email" required errors={errors}>
            {props => (
              <Input
                {...props}
                type="email"
                inputMode="email"
                autoComplete="email"
                value={values.email}
                disabled={sending}
                onChange={event => update("email", event.target.value)}
              />
            )}
          </FormField>

          <FormField
            name="password"
            label="Password"
            required
            errors={errors}
            hint="At least 8 characters, with at least one letter and one digit."
          >
            {props => (
              <Input
                {...props}
                type="password"
                autoComplete="new-password"
                value={values.password}
                disabled={sending}
                onChange={event => update("password", event.target.value)}
              />
            )}
          </FormField>

          <FormField name="acceptTerms" label="Terms and privacy" required errors={errors}>
            {props => (
              <div className="flex items-start gap-3">
                <input
                  {...props}
                  type="checkbox"
                  aria-required="true"
                  checked={values.acceptTerms}
                  disabled={sending}
                  onChange={event => update("acceptTerms", event.target.checked)}
                  className="mt-0.5 size-5 shrink-0 accent-main"
                />
                <label htmlFor={props.id} className="text-sm">
                  I accept the terms and privacy policy.
                </label>
              </div>
            )}
          </FormField>

          <Button type="submit" disabled={sending}>
            {sending && <Spinner />}
            {sending ? "Creating your account…" : "Create account"}
          </Button>

          <p className="text-sm">
            Already have an account?{" "}
            <Link href="/login" className="font-heading underline underline-offset-2">
              Log in
            </Link>
          </p>
        </form>
      </CardContent>
    </Card>
  );
}