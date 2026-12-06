"use client";

// ACC-15: deactivate or reactivate one hotel or airline, always after a confirmation (GEN-03).
//   PATCH /api/admin/providers/:type/:id/deactivate   (active providers)
//   PATCH /api/admin/providers/:type/:id/reactivate   (deactivated providers)
//   200 { id, type, name, isActive } · 404 not found · 409 already deactivated / already active
// After a change the server page is refreshed, so the list shows the new status.

import { useRouter } from "next/navigation";

import { ConfirmDialog } from "@/components/dialogs";
import { useToast } from "@/components/feedback";
import { Button } from "@/components/ui/button";
import { apiFetch } from "@/lib/api";

import { providerLabel, type ProviderItem, type ProviderType } from "./provider-types";

export function ProviderActions({ provider, type }: { provider: ProviderItem; type: ProviderType }) {
  const router = useRouter();
  const toast = useToast();
  const name = providerLabel(provider);
  const kind = type === "hotel" ? "hotel" : "airline";
  const listings = type === "hotel" ? "rooms" : "flights";
  const action = provider.isActive ? "deactivate" : "reactivate";

  async function change() {
    await apiFetch(`/admin/providers/${type}/${encodeURIComponent(provider.id)}/${action}`, { method: "PATCH" });
    toast.success(`${name} was ${provider.isActive ? "deactivated" : "reactivated"}.`);
    router.refresh();
  }

  if (provider.isActive) {
    return (
      <ConfirmDialog
        trigger={<Button size="sm" variant="secondary">Deactivate</Button>}
        title={`Deactivate ${name}?`}
        description={`Its ${listings} will be hidden from search and can't be booked. Confirmed bookings stay valid. The ${kind}'s moderators will be notified.`}
        confirmLabel={`Deactivate ${kind}`}
        pendingLabel="Deactivating…"
        onConfirm={change}
      />
    );
  }

  return (
    <ConfirmDialog
      trigger={<Button size="sm" variant="secondary">Reactivate</Button>}
      title={`Reactivate ${name}?`}
      description={`Its ${listings} will be visible and bookable again. The ${kind}'s moderators will be notified.`}
      confirmLabel={`Reactivate ${kind}`}
      pendingLabel="Reactivating…"
      onConfirm={change}
    />
  );
}
