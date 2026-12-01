import type { Metadata } from "next";

import { LoginForm } from "./login-form";

// ACC-2 (ACC-04, ACC-05, ACC-10): /login. Guests only: the (auth) layout's RouteGuard sends a
// logged-in user away. PDF §9: static page + a client form.
export const metadata: Metadata = {
  title: "Log in",
};

export default function LoginPage() {
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center gap-6 px-4 py-10">
      <LoginForm />
    </main>
  );
}