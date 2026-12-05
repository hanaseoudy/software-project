import type { Metadata } from "next";

import { RegisterForm } from "./register-form";

// ACC-1 (ACC-01, ACC-18): /register. Guests only: the (auth) layout's RouteGuard sends a
// logged-in user away. PDF §9: static page + a client form.
export const metadata: Metadata = {
  title: "Create an account",
};

export default function RegisterPage() {
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center gap-6 px-4 py-10">
      <RegisterForm />
    </main>
  );
}