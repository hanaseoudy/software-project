"use client";

import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import { ErrorState, LoadingState } from "@/components/feedback";
import { hasRole, homeFor, loginHref, safeReturnTo } from "@/lib/auth/navigation";
import type { AccessRole } from "@/lib/auth/types";
import { useCurrentUser } from "./auth-provider";

const CHANGE_PASSWORD_PATH = "/change-password";

/** UX only: pages and backend endpoints must still enforce ownership/authorization. */
export function RouteGuard({ children, guestsOnly = false, role }: {
  children: React.ReactNode; guestsOnly?: boolean; role?: AccessRole;
}) {
  const { user, status, error, reload } = useCurrentUser();
  const router = useRouter();
  const pathname = usePathname();
  // ACC-07a / ACC-13: an account with a temporary password may only open /change-password.
  const mustChangePassword = !guestsOnly && status === "authenticated" && Boolean(user?.mustChangePassword) && pathname !== CHANGE_PASSWORD_PATH;
  useEffect(() => {
    if (status === "guest" && !guestsOnly) router.replace(loginHref());
    if (status === "authenticated" && user && guestsOnly) {
      router.replace(safeReturnTo(new URLSearchParams(window.location.search).get("returnTo"), homeFor(user)));
    }
    if (mustChangePassword) {
      const returnTo = safeReturnTo(window.location.pathname + window.location.search, "");
      router.replace(returnTo ? `${CHANGE_PASSWORD_PATH}?${new URLSearchParams({ returnTo })}` : CHANGE_PASSWORD_PATH);
    }
  }, [status, user, guestsOnly, router, mustChangePassword]);
  if (status === "error") return <ErrorState error={error} onRetry={reload} />;
  if (status === "loading" || (guestsOnly ? status !== "guest" : status !== "authenticated")) return <LoadingState label="Checking your session…" />;
  if (mustChangePassword) return <LoadingState label="Opening the password change page…" />;
  if (user && role && !hasRole(user, role)) return <ErrorState title="No access" message="Your account cannot open this page." backHref={homeFor(user)} backLabel="Go to your home page" />;
  return children;
}