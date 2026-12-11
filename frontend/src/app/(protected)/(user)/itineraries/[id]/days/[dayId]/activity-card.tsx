"use client";
import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { ConfirmDialog } from "@/components/dialogs";
import { ImageUpload } from "@/components/shared/image-upload";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { errorMessage } from "@/components/feedback";
import { IMAGE_LIMITS } from "@/lib/image-validation";
import { formatMoney } from "@/lib/format";
import { EntryForm } from "./entry-form";
import type { Activity } from "./day-data";

export function ActivityCard({ activity, disabled, onRead, onSave, onDelete, onUpload, onRemove }: {
  activity: Activity; disabled: boolean; onRead: () => Promise<Activity>;
  onSave: (body: object) => Promise<void>; onDelete: () => Promise<void>;
  onUpload: (file: File) => Promise<void>; onRemove: (url: string) => Promise<void>;
}) {
  const [editing, setEditing] = useState<Activity | null>(null), [reading, setReading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const mounted = useRef(true), lock = useRef(false);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  async function edit() {
    if (lock.current || disabled) return;
    lock.current = true; setReading(true); setError(null);
    try { const fresh = await onRead(); if (mounted.current) setEditing(fresh); }
    catch (cause) { if (mounted.current) setError(errorMessage(cause)); }
    finally { lock.current = false; if (mounted.current) setReading(false); }
  }
  return <Card>
    <CardHeader>
      <h3 className="break-words font-display text-xl text-main">{activity.name}</h3>
      <p className="whitespace-pre-wrap break-words">{activity.description}</p>
      <p className="text-sm">{activity.time ? `Time: ${activity.time}` : "No time set"} · {activity.cost === undefined ? "No cost set" : formatMoney(activity.cost, activity.currency)}</p>
    </CardHeader>
    <CardContent className="flex min-w-0 flex-col gap-5">
      {error && <p role="alert">{error}</p>}
      {editing ? <EntryForm mode="activity" initial={editing} disabled={disabled}
        onSave={async body => { await onSave(body); if (mounted.current) setEditing(null); }} onCancel={() => setEditing(null)} /> :
        <div className="flex flex-wrap gap-3">
          <Button type="button" variant="secondary" disabled={disabled || reading} onClick={() => void edit()}>{reading ? "Loading activity..." : "Edit activity"}</Button>
          <ConfirmDialog trigger={<Button type="button" variant="neutral" disabled={disabled}>Delete activity</Button>}
            title={`Delete ${activity.name}?`} description="This permanently deletes the activity and its image attachments."
            confirmLabel="Delete activity" onConfirm={onDelete} />
        </div>}
      <section aria-label={`Images for ${activity.name}`} className="flex flex-col gap-4">
        <h4 className="font-display text-lg">Activity images</h4>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {activity.images.map((url, index) => <figure key={url} className="min-w-0">
            <Image unoptimized src={url} width={400} height={240} alt={`${activity.name}, image ${index + 1}`}
              className="h-40 w-full rounded-base border-2 border-border object-cover" />
            <figcaption className="mt-2">
              <ConfirmDialog trigger={<Button type="button" variant="secondary" disabled={disabled} aria-label={`Remove image ${index + 1} from ${activity.name}`}>Remove image</Button>}
                title="Remove activity image?" description="This removes this image attachment."
                confirmLabel="Remove image" onConfirm={() => onRemove(url)} />
            </figcaption>
          </figure>)}
        </div>
        <ImageUpload maxFiles={IMAGE_LIMITS.activity} currentCount={activity.images.length} disabled={disabled} upload={onUpload} />
      </section>
    </CardContent>
  </Card>;
}
