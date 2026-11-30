import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { SessionRecovery } from "@/components/auth";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { isApiError, isUnauthorized } from "@/lib/api";
import { serverFetch } from "@/lib/api/server";

import { EditItineraryForm, type EditableItinerary } from "./edit-itinerary-form";

// ITN-01: /itineraries/[id]/edit, the owner edits title, countries and start date.
// PDF §9 itinerary editor: Dynamic SSR + client components. The itinerary is loaded on
// the server with GET /api/itineraries/:id, which only returns the owner's itinerary
// (anyone else's is a 404), then the form is a client component.
// Errors follow frontend/README.md "Errors in Server Components": no re-throw.
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Edit itinerary",
};

export default async function EditItineraryPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;

  let itinerary: EditableItinerary;
  try {
    itinerary = await serverFetch<EditableItinerary>(`/itineraries/${encodeURIComponent(id)}`);
  } catch (error) {
    if (isUnauthorized(error)) return <SessionRecovery />;
    // 404: not found or not mine; 400: not a valid itinerary id
    if (isApiError(error) && (error.status === 404 || error.status === 400)) notFound();
    return (
      <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col items-start gap-4 px-4 py-10">
        <h1 className="text-3xl sm:text-4xl">Edit itinerary</h1>
        <p role="alert" className="text-sm font-heading text-main">
          {isApiError(error) ? error.message : "We couldn't load this itinerary. Please try again later."}
        </p>
        <Link href="/itineraries" className={buttonVariants({ variant: "neutral" })}>
          Back to my itineraries
        </Link>
      </main>
    );
  }

  return (
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-6 px-4 py-10">
      <h1 className="text-3xl sm:text-4xl">Edit itinerary</h1>
      <Card>
        <CardHeader>
          <CardTitle className="font-display text-xl [overflow-wrap:anywhere]">{itinerary.title}</CardTitle>
          <CardDescription>Change the title, the countries or the start date, then save.</CardDescription>
        </CardHeader>
        <CardContent>
          <EditItineraryForm
            itinerary={{
              id: itinerary.id,
              title: itinerary.title,
              countryIds: itinerary.countryIds,
              startDate: itinerary.startDate,
              dayCount: itinerary.dayCount,
            }}
          />
        </CardContent>
      </Card>
    </main>
  );
}
