import type { Metadata } from "next";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

import { CreateItineraryForm } from "./create-itinerary-form";

// ITN-01: /itineraries/new (registered users; the (user) layout's RouteGuard and the
// backend's JwtAuthGuard protect it). PDF §9 itinerary editor: Dynamic SSR + client
// components, so the page is rendered per request and the form is a client component.
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "New itinerary",
};

export default function NewItineraryPage() {
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-6 px-4 py-10">
      <h1 className="text-3xl sm:text-4xl">Create an itinerary</h1>
      <Card>
        <CardHeader>
          <CardTitle className="font-display text-xl">Trip details</CardTitle>
          <CardDescription>
            Give your trip a title, choose the countries you will visit and the day it starts. You can add days,
            cities and activities after creating it.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <CreateItineraryForm />
        </CardContent>
      </Card>
    </main>
  );
}
