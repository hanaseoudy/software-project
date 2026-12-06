"use client";

// ACC-06: log out. useCurrentUser().logout() calls POST /api/auth/logout (the backend clears
// the cookies and revokes the refresh token) and then reloads the app on the home page.

import { useState } from "react";

import { useCurrentUser } from "@/components/auth";
import { Spinner } from "@/components/feedback";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader } from "@/components/ui/card";

export function LogoutSection() {
  const { logout } = useCurrentUser();
  const [loggingOut, setLoggingOut] = useState(false);
  const [failed, setFailed] = useState(false);

  async function handleLogout() {
    if (loggingOut) return;
    setFailed(false);
    setLoggingOut(true);
    try {
      await logout();
    } catch {
      setFailed(true);
      setLoggingOut(false);
    }
  }

  return (
    <Card>
      <CardHeader>
        <h2 className="font-display text-xl font-heading leading-none">Log out</h2>
        <CardDescription>End your session on this device.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col items-start gap-3">
        {failed && (
          <p role="alert" className="text-sm font-heading text-main">
            We couldn&apos;t log you out. Please try again.
          </p>
        )}
        <Button variant="secondary" disabled={loggingOut} onClick={() => void handleLogout()}>
          {loggingOut && <Spinner />}
          {loggingOut ? "Logging out…" : "Log out"}
        </Button>
      </CardContent>
    </Card>
  );
}
