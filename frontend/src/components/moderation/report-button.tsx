"use client";

// FND-11 / GEN-09: a registered user reports a post, comment, review or itinerary with a
// reason, at most once per item (POST /api/reports). The backend enforces "once per item"
// (409); the button then shows "Reported" so the user isn't asked again.
//
// Usage:
//   <ReportButton contentType="review" contentId={review.id} />
// Shown only to logged-in registered users (role "user"); guests, moderators and admins
// see nothing (admins use <AdminContentActions />).

import { Dialog } from "@base-ui/react/dialog";
import { Flag } from "lucide-react";
import { useId, useRef, useState, type FormEvent } from "react";

import { useCurrentUser } from "@/components/auth";
import { Spinner, useToast } from "@/components/feedback";
import { Button } from "@/components/ui/button";
import { apiFetch, isApiError } from "@/lib/api";
import { cn } from "@/lib/utils";

import { CONTENT_LABEL, REPORT_REASON_MAX_LENGTH, type ContentType } from "./types";

export interface ReportButtonProps {
  contentType: ContentType;
  contentId: string;
  /** Set when the page already knows this user reported the item. */
  alreadyReported?: boolean;
  /** Called after a report is saved (e.g. to update a counter). */
  onReported?: () => void;
  className?: string;
}

const textareaClass =
  "flex min-h-28 w-full rounded-base border-2 border-border bg-secondary-background px-3 py-2 text-sm font-base text-foreground placeholder:text-foreground/50 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:cursor-not-allowed disabled:opacity-50";

export function ReportButton({ contentType, contentId, alreadyReported = false, onReported, className }: ReportButtonProps) {
  const { user } = useCurrentUser();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [reported, setReported] = useState(alreadyReported);
  const inFlight = useRef(false);
  const fieldId = useId();
  const errorId = `${fieldId}-error`;
  const label = CONTENT_LABEL[contentType];

  if (user?.role !== "user") return null;

  if (reported) {
    return (
      <Button type="button" variant="secondary" size="sm" disabled className={className}>
        <Flag aria-hidden="true" />
        Reported
      </Button>
    );
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (inFlight.current) return;
    const text = reason.trim();
    if (!text) return setError("Tell us why you are reporting this.");
    if (text.length > REPORT_REASON_MAX_LENGTH) return setError(`Use at most ${REPORT_REASON_MAX_LENGTH} characters.`);

    inFlight.current = true;
    setSaving(true);
    setError(null);
    try {
      await apiFetch("/reports", { method: "POST", json: { contentType, contentId, reason: text } });
      toast.success("Thanks. An admin will look at your report.");
      setReported(true);
      setOpen(false);
      onReported?.();
    } catch (cause) {
      if (isApiError(cause) && cause.status === 409) {
        // GEN-09: once per item.
        toast.info(`You have already reported this ${label}.`);
        setReported(true);
        setOpen(false);
      } else if (isApiError(cause) && cause.fieldErrors.reason?.length) {
        setError(cause.fieldErrors.reason[0]);
      } else if (isApiError(cause) && cause.status === 404) {
        setError(`This ${label} is no longer available.`);
      } else {
        setError(isApiError(cause) ? cause.message : "We couldn't send your report. Please try again.");
      }
    } finally {
      inFlight.current = false;
      setSaving(false);
    }
  }

  return (
    <Dialog.Root
      open={open}
      onOpenChange={(next, details) => {
        if (inFlight.current) return details.cancel();
        setOpen(next);
        if (!next) setError(null);
      }}
    >
      <Dialog.Trigger
        render={
          <Button type="button" variant="secondary" size="sm" className={className}>
            <Flag aria-hidden="true" />
            Report
          </Button>
        }
      />
      <Dialog.Portal>
        <Dialog.Backdrop className="fixed inset-0 z-50 bg-foreground/40" />
        <Dialog.Popup className="fixed top-1/2 left-1/2 z-50 flex max-h-[calc(100dvh_-_2rem)] w-[calc(100%_-_2rem)] max-w-lg -translate-x-1/2 -translate-y-1/2 flex-col gap-4 overflow-y-auto rounded-base border-2 border-border bg-background p-5 text-foreground shadow-shadow [overflow-wrap:anywhere] sm:p-6">
          <Dialog.Title className="font-display text-2xl text-main">Report this {label}</Dialog.Title>
          <Dialog.Description>
            Tell the admins what is wrong with it. You can report each {label} once.
          </Dialog.Description>
          <form noValidate onSubmit={handleSubmit} className="flex flex-col gap-4" aria-busy={saving || undefined}>
            <div className="flex flex-col gap-2">
              <label htmlFor={fieldId} className="text-sm font-heading">
                Reason <span className="font-base">(required)</span>
              </label>
              <p className="text-sm">
                {reason.trim().length}/{REPORT_REASON_MAX_LENGTH} characters
              </p>
              <textarea
                id={fieldId}
                className={textareaClass}
                value={reason}
                maxLength={REPORT_REASON_MAX_LENGTH}
                disabled={saving}
                aria-invalid={error ? true : undefined}
                aria-describedby={error ? errorId : undefined}
                onChange={(event) => setReason(event.target.value)}
              />
              {error && (
                <p id={errorId} role="alert" className="text-sm font-heading text-main">
                  {error}
                </p>
              )}
            </div>
            <div className={cn("flex flex-col gap-3 sm:flex-row sm:justify-end")}>
              <Dialog.Close render={<Button type="button" variant="secondary" disabled={saving} />}>Cancel</Dialog.Close>
              <Button type="submit" disabled={saving}>
                {saving && <Spinner />}
                Send report
              </Button>
            </div>
          </form>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
