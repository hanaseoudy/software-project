import type { Metadata } from "next";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

import { CreateAirlineForm } from "./create-airline-form";

// FLT-15 (FLT-01, GEN-08): /admin/system/airlines/new. Admin only: the admin layout's
// RouteGuard and the backend's RolesGuard on POST /api/airlines. PDF §9 admin dashboards:
// Dynamic SSR + a client form.
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Create airline",
};

export default function CreateAirlinePage() {
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-6 px-4 py-10">
      <h1 className="text-3xl sm:text-4xl">Create an airline</h1>
      <Card>
        <CardHeader>
          <CardTitle className="font-display text-xl">Airline profile</CardTitle>
          <CardDescription>
            Add the airline to the platform. After it is created you can create an airline moderator account for it,
            who then manages the airline&apos;s flights and policies.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <CreateAirlineForm />
        </CardContent>
      </Card>
    </main>
  );
}
