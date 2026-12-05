import type { Metadata } from "next";

import { ChangePasswordForm } from "./change-password-form";

// ACC-3 (ACC-07a, ACC-13): /change-password, its own page separate from the account settings.
// Any logged-in role: the (protected) layout's RouteGuard sends guests to /login first.
export const metadata: Metadata = {
  title: "Change password",
};

export default function ChangePasswordPage() {
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center gap-6 px-4 py-10">
      <ChangePasswordForm />
    </main>
  );
}