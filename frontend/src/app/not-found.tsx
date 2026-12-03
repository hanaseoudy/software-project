import type { Metadata } from "next";

import { ErrorState } from "@/components/feedback";

// ACC-11 (GEN-16): the 404 page for every URL that doesn't exist, and for any page that calls
// notFound(). The backend answers 404 for a booking or itinerary that isn't yours, so this page
// covers that case too without saying whether it exists.
export const metadata: Metadata = {
  title: "Page not found",
};

export default function NotFound() {
  return (
    <main className="mx-auto flex w-full max-w-5xl flex-1 items-center px-4 py-10">
      <ErrorState
        title="Page not found"
        message="We couldn't find this page. It may have been removed, or the link may be wrong."
        backHref="/"
        backLabel="Go to the home page"
      />
    </main>
  );
}