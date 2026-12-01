"use client";

// FND-11 / GEN-10: an admin hides or deletes a post, comment, review or itinerary directly
// on the content (PATCH /api/admin/content/:type/:id/hide, DELETE /api/admin/content/:type/:id).
// Both ask for confirmation with the shared ConfirmDialog (GEN-03). Hidden content stays
// visible to its author and admins, so the page decides what to do next through the callbacks.
//
// Usage:
//   <AdminContentActions
//     contentType="post"
//     contentId={post.id}
//     hidden={post.isHidden}
//     onHidden={() => router.refresh()}
//     onDeleted={() => router.push("/blog")}
//   />
// Shown only to admins; everyone else sees nothing.

import { EyeOff, Trash2 } from "lucide-react";
import { useState } from "react";

import { useCurrentUser } from "@/components/auth";
import { ConfirmDialog } from "@/components/dialogs";
import { useToast } from "@/components/feedback";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { apiFetch } from "@/lib/api";
import { cn } from "@/lib/utils";

import { CONTENT_LABEL, contentPath, type ContentType } from "./types";

export interface ModerationResult {
  action: "hide" | "delete";
  contentType: ContentType;
  contentId: string;
  reportsResolved: number;
}

export interface AdminContentActionsProps {
  contentType: ContentType;
  contentId: string;
  /** The item is already hidden: the Hide button is replaced by a "Hidden" badge. */
  hidden?: boolean;
  onHidden?: (result: ModerationResult) => void;
  onDeleted?: (result: ModerationResult) => void;
  className?: string;
}

function resolvedText(count: number) {
  return count > 0 ? ` ${count} open ${count === 1 ? "report was" : "reports were"} resolved.` : "";
}

export function AdminContentActions({
  contentType,
  contentId,
  hidden = false,
  onHidden,
  onDeleted,
  className,
}: AdminContentActionsProps) {
  const { user } = useCurrentUser();
  const toast = useToast();
  const [isHidden, setIsHidden] = useState(hidden);
  const [deleted, setDeleted] = useState(false);
  const label = CONTENT_LABEL[contentType];

  if (user?.role !== "admin" || deleted) return null;

  // ConfirmDialog keeps the dialog open and shows the backend message when these throw.
  async function hide() {
    const result = await apiFetch<ModerationResult>(`${contentPath(contentType, contentId)}/hide`, { method: "PATCH" });
    setIsHidden(true);
    toast.success(`The ${label} is hidden.${resolvedText(result.reportsResolved)}`);
    onHidden?.(result);
  }

  async function remove() {
    const result = await apiFetch<ModerationResult>(contentPath(contentType, contentId), { method: "DELETE" });
    setDeleted(true);
    toast.success(`The ${label} was deleted.${resolvedText(result.reportsResolved)}`);
    onDeleted?.(result);
  }

  return (
    <div className={cn("flex flex-wrap items-center gap-2", className)} role="group" aria-label={`Admin actions for this ${label}`}>
      {isHidden ? (
        <Badge variant="neutral">
          <EyeOff aria-hidden="true" />
          Hidden
        </Badge>
      ) : (
        <ConfirmDialog
          trigger={
            <Button variant="secondary" size="sm">
              <EyeOff aria-hidden="true" />
              Hide
            </Button>
          }
          title={`Hide this ${label}?`}
          description={`Only its author and admins will see it. Open reports about it are marked resolved.`}
          confirmLabel={`Hide ${label}`}
          pendingLabel="Hiding…"
          onConfirm={hide}
        />
      )}
      <ConfirmDialog
        trigger={
          <Button variant="secondary" size="sm">
            <Trash2 aria-hidden="true" />
            Delete
          </Button>
        }
        title={`Delete this ${label}?`}
        description={`This can't be undone. Open reports about it are marked resolved.`}
        confirmLabel={`Delete ${label}`}
        pendingLabel="Deleting…"
        onConfirm={remove}
      />
    </div>
  );
}
