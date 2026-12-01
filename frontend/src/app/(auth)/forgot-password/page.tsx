import type { Metadata } from "next";

import { ForgotPasswordForm } from "./forgot-password-form";

// ACC-07 (planning ID ACC-13): /forgot-password. Guests only: the (auth) layout's RouteGuard
// sends a logged-in user away. PDF §9: static page + a client form.
export const metadata: Metadata = {
  title: "Forgot your password?",
};

export default function ForgotPasswordPage() {
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center gap-6 px-4 py-10">
      <ForgotPasswordForm />
    </main>
  );
}
