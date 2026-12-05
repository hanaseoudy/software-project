import type { Metadata } from "next";

import { ErrorState } from "@/components/feedback";

// ACC-11 (GEN-16): the 403 page for any page that calls forbidden() from next/navigation, for
// example when the backend answers 403 for a booking or itinerary that isn't yours.
// Needs experimental.authInterrupts in next.config.ts.
export const metadata: Metadata = {
  title: "No access",
};

export default function Forbidden() {
  return (
    <main className="mx-auto flex w-full max-w-5xl flex-1 items-center px-4 py-10">
      <ErrorState
        title="No access"
        message="You don't have permission to open this page. It may belong to another account."
        backHref="/"
        backLabel="Go to the home page"
      />
    </main>
  );
}