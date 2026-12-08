import type { Metadata } from "next";

import { SessionRecovery } from "@/components/auth";
import { ErrorState } from "@/components/feedback";
import { isApiError, isUnauthorized } from "@/lib/api";
import { serverFetch } from "@/lib/api/server";

import { ChangePasswordForm } from "../change-password/change-password-form";

import { AccountForm, type Profile } from "./account-form";
import { DeactivateSection } from "./deactivate-section";
import { LogoutSection } from "./logout-section";

// ACC-4 (ACC-06, ACC-09, ACC-19): /account, any logged-in user (the (protected) layout's
// RouteGuard). PDF §9: Dynamic SSR + client components. The profile comes from
// GET /api/users/me; ApiError is never re-thrown (frontend/README.md, "Errors in Server Components").
// ACC-5 (ACC-08): the change password section reuses the /change-password form.
// ACC-6 (ACC-12): the deactivate account danger zone at the bottom, for registered users only.
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Your account",
};

export default async function AccountPage() {
  let profile: Profile;
  try {
    profile = await serverFetch<Profile>("/users/me");
  } catch (error) {
    if (isUnauthorized(error)) return <SessionRecovery />;
    return (
      <Shell>
        <ErrorState
          title="We couldn't load your account"
          message={isApiError(error) ? error.message : "Something went wrong. Please try again."}
          backHref="/account"
          backLabel="Try again"
        />
      </Shell>
    );
  }

  return (
    <Shell>
      <AccountForm initialProfile={profile} />
      <ChangePasswordForm variant="section" />
      <LogoutSection />
      <DeactivateSection />
    </Shell>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <main className="mx-auto flex w-full max-w-xl flex-1 flex-col gap-6 px-4 py-10">
      <h1 className="font-display text-3xl font-heading">Your account</h1>
      {children}
    </main>
  );
}
