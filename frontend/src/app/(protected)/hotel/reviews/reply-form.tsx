"use client";

// HTL-16 (HTL-26): the moderator's reply to one review, POST /api/reviews/:id/reply.
// A review can have one reply (409 if it already has one, e.g. from another tab); a hidden
// review cannot be replied to. Backend messages are shown as they are (GEN-02).

import { MessageSquareReply } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";

import { Spinner, useToast } from "@/components/feedback";
import { FormField } from "@/components/forms";
import { Button } from "@/components/ui/button";
import { apiFetch, isApiError, type FieldErrors } from "@/lib/api";
import { cn } from "@/lib/utils";

import { REPLY_MAX_LENGTH, formatReviewDate, validateReply, type ReviewReply } from "./review-types";

interface Props {
  reviewId: string;
  reviewerName: string;
}

export function ReplyForm({ reviewId, reviewerName }: Props) {
  const router = useRouter();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [errors, setErrors] = useState<FieldErrors>({});
  const [message, setMessage] = useState<string | null>(null);
  // 409: the review already has a reply, so offer to reload and show it.
  const [alreadyReplied, setAlreadyReplied] = useState(false);
  const [saving, setSaving] = useState(false);
  const [reply, setReply] = useState<ReviewReply | null>(null);

  if (reply) return <PostedReply reply={reply} />;

  if (!open) {
    return (
      <div>
        <Button type="button" size="sm" variant="secondary" onClick={() => setOpen(true)} aria-label={`Reply to ${reviewerName}`}>
          <MessageSquareReply aria-hidden="true" />
          Reply
        </Button>
      </div>
    );
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage(null);
    setAlreadyReplied(false);
    const problem = validateReply(text);
    setErrors(problem ? { text: [problem] } : {});
    if (problem) return;
    setSaving(true);
    try {
      const saved = await apiFetch<{ reply: { text: string; repliedAt: string } }>(
        `/reviews/${encodeURIComponent(reviewId)}/reply`,
        { method: "POST", json: { text: text.trim() } },
      );
      setReply({ text: saved.reply.text, repliedAt: saved.reply.repliedAt });
      toast.success("Reply posted");
    } catch (error) {
      if (isApiError(error) && Object.keys(error.fieldErrors).length > 0) {
        setErrors(error.fieldErrors);
      } else if (isApiError(error) && error.status === 409) {
        setMessage(`${error.message}. Reload the page to see it.`);
        setAlreadyReplied(true);
      } else {
        setMessage(isApiError(error) ? error.message : "We couldn't post the reply. Please try again.");
      }
    } finally {
      setSaving(false);
    }
  }

  const count = text.trim().length;

  return (
    <form noValidate onSubmit={handleSubmit} className="flex flex-col gap-3" aria-busy={saving || undefined}>
      <FormField
        id={`reply-${reviewId}`}
        name="text"
        label="Your reply"
        required
        errors={errors}
        hint={`Shown publicly under the review. You can't change it later. ${count} / ${REPLY_MAX_LENGTH} characters.`}
      >
        {(props) => (
          <textarea
            {...props}
            rows={4}
            value={text}
            disabled={saving}
            onChange={(e) => setText(e.target.value)}
            className={cn(
              "w-full rounded-base border-2 bg-secondary-background px-3 py-2 text-sm font-base text-foreground focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:cursor-not-allowed disabled:opacity-50",
              props["aria-invalid"] ? "border-main" : "border-border",
            )}
          />
        )}
      </FormField>
      {message && (
        <p role="alert" className="flex flex-wrap items-center gap-2 text-sm font-heading text-main">
          {message}
          {alreadyReplied && (
            <button type="button" className="underline underline-offset-2" onClick={() => router.refresh()}>
              Reload
            </button>
          )}
        </p>
      )}
      <div className="flex flex-wrap gap-3">
        <Button type="submit" size="sm" disabled={saving}>
          {saving && <Spinner />}
          {saving ? "Posting…" : "Post reply"}
        </Button>
        <Button
          type="button"
          size="sm"
          variant="secondary"
          disabled={saving}
          onClick={() => {
            setOpen(false);
            setErrors({});
            setMessage(null);
            setAlreadyReplied(false);
          }}
        >
          Cancel
        </Button>
      </div>
    </form>
  );
}

export function PostedReply({ reply }: { reply: ReviewReply }) {
  return (
    <div className="rounded-base border-2 border-border bg-background p-3">
      <p className="text-sm font-heading">
        Your reply · {formatReviewDate(reply.repliedAt)}
      </p>
      <p className="mt-1 whitespace-pre-line text-sm">{reply.text}</p>
    </div>
  );
}
