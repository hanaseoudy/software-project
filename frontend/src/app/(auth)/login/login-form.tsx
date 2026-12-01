"use client";

// ACC-2 (ACC-04, ACC-05, ACC-10): log in with email and password.
//   POST /api/auth/login  { email, password }  ->  200 the user (role, providerType, providerId, mustChangePassword)
//   401 "Invalid email or password" (same message for a wrong email or a wrong password)
//   403 "Account suspended"
//   423 "Account locked after too many failed login attempts. Try again in N minute(s)."
// On success: /change-password first when the account must change its password, otherwise
// back to the page the guest was sent away from (?returnTo=, ACC-10) or the role's home page.
// A full page load is used on purpose so the auth context starts from the new session.

import Link from "next/link";
import { useState, type FormEvent } from "react";

import { Spinner } from "@/components/feedback";
import { FormField } from "@/components/forms";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { apiFetch, isApiError, NETWORK_ERROR_STATUS, type FieldErrors } from "@/lib/api";
import { homeFor, safeReturnTo } from "@/lib/auth/navigation";
import type { CurrentUser } from "@/lib/auth/types";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const SUSPENDED_MESSAGE = "An administrator has suspended this account, so you can't log in right now.";

export interface LoginValues {
  email: string;
  password: string;
}

interface LoginProblem {
  title: string;
  message: string;
}

/** Mirrors LoginDto (IsEmail, password not empty) so the user sees it before sending (GEN-13: UX only). */
export function validateLogin({ email, password }: LoginValues): FieldErrors {
  const errors: FieldErrors = {};
  const trimmed = email.trim();
  if (!trimmed) errors.email = ["Enter your email address."];
  else if (!EMAIL_PATTERN.test(trimmed)) errors.email = ["Enter a valid email address, for example name@example.com."];
  if (!password) errors.password = ["Enter your password."];
  return errors;
}

/** Where to go after a successful login. */
export function destinationAfterLogin(user: CurrentUser, search: string): string {
  const returnTo = new URLSearchParams(search).get("returnTo");
  if (user.mustChangePassword) {
    const safe = safeReturnTo(returnTo, "");
    return safe ? `/change-password?${new URLSearchParams({ returnTo: safe })}` : "/change-password";
  }
  return safeReturnTo(returnTo, homeFor(user));
}

/** ACC-04 / ACC-05: the three failure cases each get their own title. */
export function loginProblem(error: unknown): LoginProblem {
  if (!isApiError(error)) return { title: "Login failed", message: "We couldn't log you in. Please try again." };
  if (error.status === 401) return { title: "Login failed", message: error.message };
  if (error.status === 403) return { title: "Account suspended", message: SUSPENDED_MESSAGE };
  if (error.status === 423) return { title: "Account locked", message: error.message };
  if (error.status === NETWORK_ERROR_STATUS) return { title: "No connection", message: error.message };
  return { title: "Login failed", message: error.message };
}

export function LoginForm({ navigate = (url: string) => window.location.assign(url) }: { navigate?: (url: string) => void }) {
  const [values, setValues] = useState<LoginValues>({ email: "", password: "" });
  const [errors, setErrors] = useState<FieldErrors>({});
  const [problem, setProblem] = useState<LoginProblem | null>(null);
  const [sending, setSending] = useState(false);
  const [redirecting, setRedirecting] = useState(false);
  const busy = sending || redirecting;

  function update(field: keyof LoginValues, value: string) {
    setValues(current => ({ ...current, [field]: value }));
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setProblem(null);
    const clientErrors = validateLogin(values);
    setErrors(clientErrors);
    if (Object.keys(clientErrors).length > 0) return;

    setSending(true);
    try {
      const user = await apiFetch<CurrentUser>("/auth/login", {
        method: "POST",
        json: { email: values.email.trim(), password: values.password },
        authRedirect: false,
      });
      setRedirecting(true);
      navigate(destinationAfterLogin(user, window.location.search));
    } catch (error) {
      if (isApiError(error) && error.status === 400 && Object.keys(error.fieldErrors).length > 0) {
        setErrors(error.fieldErrors);
      } else {
        setProblem(loginProblem(error));
        setValues(current => ({ ...current, password: "" }));
      }
    } finally {
      setSending(false);
    }
  }

  return (
    <Card>
      <CardHeader>
        <h1 className="font-display text-2xl font-heading leading-none">Log in</h1>
        <CardDescription>Welcome back. Log in with your email and password.</CardDescription>
      </CardHeader>
      <CardContent>
        <form noValidate onSubmit={handleSubmit} className="flex flex-col gap-6" aria-busy={busy || undefined}>
          {problem && (
            <div role="alert" className="flex flex-col gap-1 rounded-base border-2 border-border bg-mustard p-4 text-foreground">
              <p className="font-heading">{problem.title}</p>
              <p className="text-sm [overflow-wrap:anywhere]">{problem.message}</p>
            </div>
          )}

          <FormField name="email" label="Email" required errors={errors}>
            {props => (
              <Input
                {...props}
                type="email"
                inputMode="email"
                autoComplete="email"
                value={values.email}
                disabled={busy}
                onChange={event => update("email", event.target.value)}
              />
            )}
          </FormField>

          <FormField name="password" label="Password" required errors={errors}>
            {props => (
              <Input
                {...props}
                type="password"
                autoComplete="current-password"
                value={values.password}
                disabled={busy}
                onChange={event => update("password", event.target.value)}
              />
            )}
          </FormField>

          <Link href="/forgot-password" className="self-start text-sm font-heading underline underline-offset-2">
            Forgot your password?
          </Link>

          <Button type="submit" disabled={busy}>
            {busy && <Spinner />}
            {redirecting ? "Logging you in…" : "Log in"}
          </Button>

          <p className="text-sm">
            New here?{" "}
            <Link href="/register" className="font-heading underline underline-offset-2">
              Create an account
            </Link>
          </p>
        </form>
      </CardContent>
    </Card>
  );
}