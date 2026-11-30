"use client";

// BON-02: the shared "Save" button for a hotel page (/hotels/[id], HTL-2) and a public
// itinerary page (/explore/[id], ITN-10).
//
//   <SaveButton type="hotel" id={hotel.id} />
//   <SaveButton type="itinerary" id={itinerary.id} />
//   <SaveButton type="hotel" id={hotel.id} initialSaved={false} onChange={(saved) => …} />
//
// - Registered user: "Save" -> PUT /api/favourites/:type/:id. "Saved" -> asks for
//   confirmation (GEN-03), then DELETE /api/favourites/:type/:id.
//   Without `initialSaved` it finds out itself whether the item is already saved.
//   Cost: there is no single-item "is it saved?" endpoint, so it reads the user's
//   favourites of that type page by page (10 per request, newest first, at most 50
//   requests) and stays disabled until it knows. That is one request for most users;
//   pass `initialSaved` when the page already knows, to skip it. A single-item check on
//   the backend would need the team leader's approval (no new endpoint added here).
// - Guest: "Save" sends them to /login and back to this page (ACC-10).
// - Admin or moderator: nothing is rendered (only registered users have favourites).

import { Bookmark, BookmarkCheck } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import { useCurrentUser } from "@/components/auth";
import { ConfirmDialog } from "@/components/dialogs";
import { Spinner, useToast } from "@/components/feedback";
import { Button } from "@/components/ui/button";
import { loginHref } from "@/lib/auth/navigation";

import { isFavourite, removeFavourite, saveFavourite, type FavouriteType } from "./favourites-api";

export interface SaveButtonProps {
  type: FavouriteType;
  /** The hotel id or the itinerary id. */
  id: string;
  /** Pass it when the page already knows; otherwise the button checks GET /api/favourites. */
  initialSaved?: boolean;
  /** Called after a successful save (true) or removal (false). */
  onChange?: (saved: boolean) => void;
  className?: string;
}

const NOUN: Record<FavouriteType, string> = { hotel: "hotel", itinerary: "itinerary" };

export function SaveButton({ type, id, initialSaved, onChange, className }: SaveButtonProps) {
  const { user, status } = useCurrentUser();
  const router = useRouter();
  const toast = useToast();
  const isUser = status === "authenticated" && user?.role === "user";
  // null = not known yet
  const [checked, setChecked] = useState<{ key: string; saved: boolean } | null>(null);
  const [saving, setSaving] = useState(false);
  const key = `${type}:${id}:${user?.id ?? ""}`;

  useEffect(() => {
    if (!isUser || initialSaved !== undefined) return;
    let active = true;
    isFavourite(type, id).then(
      (saved) => active && setChecked({ key, saved }),
      () => active && setChecked({ key, saved: false }), // unknown: offer "Save" (saving twice is harmless)
    );
    return () => {
      active = false;
    };
  }, [isUser, initialSaved, type, id, key]);

  const [override, setOverride] = useState<{ key: string; saved: boolean } | null>(null);
  const saved =
    override?.key === key ? override.saved : initialSaved ?? (checked?.key === key ? checked.saved : null);

  if (status === "authenticated" && !isUser) return null;

  if (status === "loading" || (isUser && saved === null)) {
    return (
      <Button type="button" variant="neutral" className={className} disabled aria-busy="true">
        <Bookmark aria-hidden="true" /> Save
      </Button>
    );
  }

  if (!isUser) {
    // guest (or the session could not be read): log in first, then come back here
    return (
      <Button type="button" variant="neutral" className={className} onClick={() => router.push(loginHref())}>
        <Bookmark aria-hidden="true" /> Save
      </Button>
    );
  }

  async function save() {
    setSaving(true);
    try {
      await saveFavourite(type, id);
      setOverride({ key, saved: true });
      onChange?.(true);
      toast.success(`Saved to your favourites`);
    } catch (error) {
      toast.error(error);
    } finally {
      setSaving(false);
    }
  }

  async function remove() {
    // errors are shown inside the confirm dialog, which stays open for a retry
    await removeFavourite(type, id);
    setOverride({ key, saved: false });
    onChange?.(false);
    toast.success("Removed from your favourites");
  }

  if (saved) {
    return (
      <ConfirmDialog
        trigger={
          <Button type="button" variant="default" className={className} aria-pressed="true">
            <BookmarkCheck aria-hidden="true" /> Saved
          </Button>
        }
        title="Remove from favourites?"
        description={`This ${NOUN[type]} will be removed from your favourites. You can save it again at any time.`}
        confirmLabel="Remove from favourites"
        dismissLabel="Keep it"
        pendingLabel="Removing…"
        onConfirm={remove}
      />
    );
  }

  return (
    <Button
      type="button"
      variant="neutral"
      className={className}
      aria-pressed="false"
      disabled={saving}
      onClick={() => void save()}
    >
      {saving ? <Spinner /> : <Bookmark aria-hidden="true" />} Save
    </Button>
  );
}
