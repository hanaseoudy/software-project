import type { Metadata } from "next";

import { ResetPasswordForm } from "./reset-password-form";

// ACC-07 (planning ID ACC-14): /reset-password?token=... Open from the link in the reset
// email, so it is in (public) and works for guests and logged-in users alike. PDF §9:
// dynamic SSR (the token is read per request) + a client form.
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Choose a new password",
};

export default async function ResetPasswordPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string | string[] }>;
}) {
  const { token } = await searchParams;
  const value = Array.isArray(token) ? token[0] : token;
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center gap-6 px-4 py-10">
      <ResetPasswordForm token={value?.trim() ?? ""} />
    </main>
  );
}
