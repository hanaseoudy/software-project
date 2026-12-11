"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useCurrentUser } from "@/components/auth";
import { ConfirmDialog } from "@/components/dialogs";
import { Spinner, useToast } from "@/components/feedback";
import { SaveButton } from "@/components/favourites";
import { AdminContentActions, ReportButton } from "@/components/moderation";
import { Button } from "@/components/ui/button";
import { apiFetch, isApiError } from "@/lib/api";
import { loginHref } from "@/lib/auth/navigation";

export function PublicItineraryActions({ id }: { id: string }) {
  const { status, user } = useCurrentUser();
  const router = useRouter();
  const toast = useToast();
  const inFlight = useRef(false);
  const [pending, setPending] = useState(false);
  const clone = async () => {
    if (inFlight.current) return;
    inFlight.current = true; setPending(true);
    try {
      const result = await apiFetch<{ id?: string }>(`/itineraries/${encodeURIComponent(id)}/clone`, { method: "POST" });
      if (!result.id) throw new Error("The clone response did not include the new itinerary id.");
      toast.success("Itinerary copied to your private itineraries.");
      router.push(`/itineraries/${encodeURIComponent(result.id)}`);
    } catch (error) {
      toast.error(isApiError(error) ? error.message : "We couldn't clone this itinerary. Please try again.");
    } finally { inFlight.current = false; setPending(false); }
  };

  const cloneControl = status === "authenticated" && user?.role === "user" ? (
    <ConfirmDialog
      trigger={<Button type="button" disabled={pending}>{pending && <Spinner />} Clone itinerary</Button>}
      title="Clone this itinerary?"
      description="A private, independent copy will be added to your itineraries."
      confirmLabel="Clone itinerary"
      pendingLabel="Cloning…"
      onConfirm={clone}
    />
  ) : status === "loading" ? (
    <Button type="button" disabled aria-busy="true"><Spinner /> Clone itinerary</Button>
  ) : user?.role === "admin" || user?.role === "moderator" ? null : (
    <Button type="button" onClick={() => router.push(loginHref())}>Log in to clone</Button>
  );

  return <div className="flex flex-wrap gap-3" aria-label="Itinerary actions">
    {cloneControl}
    <SaveButton type="itinerary" id={id} />
    <ReportButton contentType="itinerary" contentId={id} />
    <AdminContentActions contentType="itinerary" contentId={id} onDeleted={() => router.push("/explore")} />
  </div>;
}
