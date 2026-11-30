import type { Metadata } from "next";

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

import { CreateHotelForm } from "./create-hotel-form";

// HTL-15 (HTL-01, GEN-12): /admin/system/hotels/new. Admin only: the admin layout's
// RouteGuard and the backend's RolesGuard on POST /api/hotels. PDF §9 admin dashboards:
// Dynamic SSR + a client form.
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Create hotel",
};

export default function CreateHotelPage() {
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col gap-6 px-4 py-10">
      <h1 className="text-3xl sm:text-4xl">Create a hotel</h1>
      <Card>
        <CardHeader>
          <CardTitle className="font-display text-xl">Hotel profile</CardTitle>
          <CardDescription>
            Add the hotel to the platform. After it is created you can create a hotel moderator account for it, who
            then adds the rooms, photos and policies.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <CreateHotelForm />
        </CardContent>
      </Card>
    </main>
  );
}
