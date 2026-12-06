"use client";

// ACC-02 (optional): what /verify-email shows after the server checked the link.
// - VerifiedNotice: the email is verified; the shared current user is reloaded so the rest of
//   the app (booking, navbar) sees emailVerified straight away.
// - ResendVerification: the link is missing, used or expired. A new link needs a logged-in
//   account (POST /api/auth/resend-verification uses the session, not an email address):
//   200 { message: "Verification email sent" } · 401 not logged in · 409 already verified.

import Link from "next/link";
import { useEffect, useRef, useState } from "react";

import { useCurrentUser } from "@/components/auth";
import { LoadingState, Spinner } from "@/components/feedback";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader } from "@/components/ui/card";
import { apiFetch, isApiError } from "@/lib/api";
import { loginHref } from "@/lib/auth/navigation";

export function VerifiedNotice() {
  const { status, reload } = useCurrentUser();
  const reloaded = useRef(false);

  useEffect(() => {
    // once: a logged-in user's emailVerified was false until now
    if (status === "authenticated" && !reloaded.current) {
      reloaded.current = true;
      void reload();
    }
  }, [status, reload]);

  return (
    <Card>
      <CardHeader>
        <h1 className="font-display text-2xl font-heading leading-none">Email verified</h1>
        <CardDescription>Thank you for confirming your email address.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-6">
        <p role="status">You can now book flights and hotels.</p>
        <Link
          href={status === "authenticated" ? "/" : "/login"}
          className={buttonVariants({ className: "self-start" })}
        >
          {status === "authenticated" ? "Go to the home page" : "Log in"}
        </Link>
      </CardContent>
    </Card>
  );
}

export function ResendVerification({
  title,
  message,
  navigate = (url) => window.location.assign(url),
}: {
  title: string;
  message: string;
  /** Full page load to the login page (replaceable in tests). */
  navigate?: (url: string) => void;
}) {
  const { user, status } = useCurrentUser();
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [alreadyVerified, setAlreadyVerified] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function resend() {
    if (sending) return;
    setError(null);
    setSending(true);
    try {
      await apiFetch("/auth/resend-verification", { method: "POST" });
      setSent(true);
    } catch (err) {
      if (isApiError(err) && err.status === 409) setAlreadyVerified(true);
      else setError(isApiError(err) ? err.message : "We couldn't send a new link. Please try again.");
    } finally {
      setSending(false);
    }
  }

  let body: React.ReactNode;
  if (status === "loading") {
    body = <LoadingState label="Checking your session…" />;
  } else if (status !== "authenticated" || !user) {
    body = (
      <>
        <p>Log in to get a new verification link. It is sent to the email address of your account.</p>
        <Button className="self-start" onClick={() => navigate(loginHref())}>
          Log in
        </Button>
      </>
    );
  } else if (alreadyVerified || user.emailVerified) {
    body = (
      <>
        <p role="status">Your email address is already verified. You can book flights and hotels.</p>
        <Link href="/" className={buttonVariants({ className: "self-start" })}>
          Go to the home page
        </Link>
      </>
    );
  } else if (sent) {
    body = (
      <p role="status" className="[overflow-wrap:anywhere]">
        We sent a new link to <span className="font-heading">{user.email}</span>. It works for 24 hours, and older links
        stop working.
      </p>
    );
  } else {
    body = (
      <>
        <p className="[overflow-wrap:anywhere]">
          We&apos;ll send a new link to <span className="font-heading">{user.email}</span>.
        </p>
        {error && (
          <p role="alert" className="text-sm font-heading text-main [overflow-wrap:anywhere]">
            {error}
          </p>
        )}
        <Button className="self-start" disabled={sending} onClick={() => void resend()}>
          {sending && <Spinner />}
          {sending ? "Sending…" : "Send a new link"}
        </Button>
      </>
    );
  }

  return (
    <Card>
      <CardHeader>
        <h1 className="font-display text-2xl font-heading leading-none">{title}</h1>
        <CardDescription>{message}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">{body}</CardContent>
    </Card>
  );
}
