"use client";

// BLG-05 / BLG-07 / GEN-09: the comments of a post, oldest first (as the backend sends them).
// - Logged in: add a comment (non-empty, max 500 characters; POST /api/posts/:id/comments),
//   edit or delete your own (PATCH / DELETE /api/comments/:id; delete asks first, GEN-03),
//   report someone else's (shared <ReportButton />, once per comment).
// - Guest: "Comment" and "Report" send them to /login and back (ACC-10).
// The backend's field errors are shown next to the text box (GEN-02).

import { Flag, MessageSquare } from "lucide-react";
import Link from "next/link";
import { useState, type FormEvent } from "react";

import { useCurrentUser } from "@/components/auth";
import { ConfirmDialog } from "@/components/dialogs";
import { EmptyState, Spinner, useToast } from "@/components/feedback";
import { FormField } from "@/components/forms";
import { AdminContentActions, ReportButton } from "@/components/moderation";
import { Button } from "@/components/ui/button";
import { apiFetch, isApiError, type FieldErrors } from "@/lib/api";
import { cn } from "@/lib/utils";

import { authorHref, COMMENT_MAX_LENGTH, formatPostDate, type PostComment } from "./post-api";
import { GuestAction } from "./guest-action";

const textareaClass =
  "flex min-h-24 w-full rounded-base border-2 bg-secondary-background px-3 py-2 text-sm font-base text-foreground placeholder:text-foreground/50 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:cursor-not-allowed disabled:opacity-50";

/** UX only (the backend decides): BLG-05 non-empty, at most 500 characters. */
export function validateComment(text: string): FieldErrors {
  const trimmed = text.trim();
  if (!trimmed) return { text: ["Write a comment first."] };
  if (trimmed.length > COMMENT_MAX_LENGTH) return { text: [`A comment can have at most ${COMMENT_MAX_LENGTH} characters.`] };
  return {};
}

/** The comment as POST / PATCH return it (CommentResponseDto): the author has only an id. */
interface SavedComment {
  id: string;
  author: { id: string };
  text: string;
  createdAt: string;
}

function CommentForm({
  label,
  initialText = "",
  submitLabel,
  onSubmit,
  onCancel,
}: {
  label: string;
  initialText?: string;
  submitLabel: string;
  onSubmit: (text: string) => Promise<void>;
  onCancel?: () => void;
}) {
  const [text, setText] = useState(initialText);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);
    const clientErrors = validateComment(text);
    setErrors(clientErrors);
    if (Object.keys(clientErrors).length) return;
    setSaving(true);
    try {
      await onSubmit(text.trim());
      if (!onCancel) setText(""); // the add form starts empty again
    } catch (error) {
      if (isApiError(error) && Object.keys(error.fieldErrors).length) setErrors(error.fieldErrors);
      else setFormError(isApiError(error) ? error.message : "We couldn't save your comment. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form noValidate onSubmit={handleSubmit} className="flex flex-col gap-3" aria-busy={saving || undefined}>
      <FormField name="text" label={label} required errors={errors} hint={`${text.length}/${COMMENT_MAX_LENGTH} characters`}>
        {(props) => (
          <textarea
            {...props}
            value={text}
            maxLength={COMMENT_MAX_LENGTH}
            disabled={saving}
            onChange={(event) => setText(event.target.value)}
            className={cn(textareaClass, props["aria-invalid"] ? "border-main" : "border-border")}
          />
        )}
      </FormField>
      {formError && (
        <p role="alert" className="text-sm font-heading text-main">
          {formError}
        </p>
      )}
      <div className="flex flex-wrap gap-3">
        <Button type="submit" size="sm" disabled={saving}>
          {saving && <Spinner />}
          {submitLabel}
        </Button>
        {onCancel && (
          <Button type="button" variant="neutral" size="sm" disabled={saving} onClick={onCancel}>
            Cancel
          </Button>
        )}
      </div>
    </form>
  );
}

export function Comments({
  postId,
  comments,
  onChange,
}: {
  postId: string;
  comments: PostComment[];
  onChange: (comments: PostComment[]) => void;
}) {
  const { user, status } = useCurrentUser();
  const toast = useToast();
  const loggedIn = status === "authenticated" && !!user;
  const [editingId, setEditingId] = useState<string | null>(null);

  async function add(text: string) {
    const saved = await apiFetch<SavedComment>(`/posts/${encodeURIComponent(postId)}/comments`, { method: "POST", json: { text } });
    // the new comment is mine: show my public name (first and last name, as the backend shows it)
    const name = [user?.firstName, user?.lastName].filter(Boolean).join(" ") || "You";
    onChange([...comments, { id: saved.id, text: saved.text, createdAt: saved.createdAt, author: { id: saved.author.id, name } }]); // oldest first
    toast.success("Comment added");
  }

  async function edit(id: string, text: string) {
    const saved = await apiFetch<SavedComment>(`/comments/${encodeURIComponent(id)}`, { method: "PATCH", json: { text } });
    onChange(comments.map((c) => (c.id === id ? { ...c, text: saved.text } : c)));
    setEditingId(null);
    toast.success("Comment updated");
  }

  async function remove(id: string) {
    await apiFetch(`/comments/${encodeURIComponent(id)}`, { method: "DELETE" });
    onChange(comments.filter((c) => c.id !== id));
    toast.success("Comment deleted");
  }

  const isAdmin = loggedIn && user.role === "admin";
  // GEN-10: the admin's Hide / Delete (the shared component shows nothing to non-admins);
  // a hidden or deleted comment is not listed any more
  const adminActions = (id: string) => (
    <AdminContentActions
      contentType="comment"
      contentId={id}
      onHidden={() => onChange(comments.filter((c) => c.id !== id))}
      onDeleted={() => onChange(comments.filter((c) => c.id !== id))}
    />
  );

  const count = `${comments.length} ${comments.length === 1 ? "comment" : "comments"}`;

  return (
    <section aria-labelledby="comments-heading" className="flex flex-col gap-4">
      <h2 id="comments-heading" className="text-2xl">
        Comments <span className="font-base text-base">({count})</span>
      </h2>

      {comments.length === 0 ? (
        <EmptyState headingLevel={3} icon={MessageSquare} title="No comments yet" message="Be the first to say something about this post." />
      ) : (
        <ul aria-label="Comments, oldest first" className="flex flex-col gap-3">
          {comments.map((comment) => {
            const mine = loggedIn && comment.author.id === user.id;
            const author = authorHref(comment.author);
            return (
              <li key={comment.id} className="flex flex-col gap-2 rounded-base border-2 border-border bg-secondary-background p-4 text-foreground">
                <p className="text-sm">
                  {author ? (
                    <Link href={author} className="font-heading underline underline-offset-2">
                      {comment.author.name}
                    </Link>
                  ) : (
                    <span className="font-heading">{comment.author.name}</span>
                  )}{" "}
                  ·{" "}
                  <time dateTime={comment.createdAt} suppressHydrationWarning>
                    {formatPostDate(comment.createdAt)}
                  </time>
                  {mine && <span className="font-heading"> · You</span>}
                </p>
                {editingId === comment.id ? (
                  <CommentForm
                    label="Edit your comment"
                    initialText={comment.text}
                    submitLabel="Save changes"
                    onSubmit={(text) => edit(comment.id, text)}
                    onCancel={() => setEditingId(null)}
                  />
                ) : (
                  <p className="text-sm whitespace-pre-line [overflow-wrap:anywhere]">{comment.text}</p>
                )}
                {editingId !== comment.id && (
                  <div className="flex flex-wrap gap-2">
                    {mine ? (
                      <>
                        <Button type="button" variant="neutral" size="sm" onClick={() => setEditingId(comment.id)}>
                          Edit
                        </Button>
                        {isAdmin ? (
                          // GEN-10: an admin can hide any comment, their own too; the admin Delete replaces the normal one
                          adminActions(comment.id)
                        ) : (
                          <ConfirmDialog
                            trigger={
                              <Button type="button" variant="neutral" size="sm">
                                Delete
                              </Button>
                            }
                            title="Delete this comment?"
                            description="Your comment will be removed from this post. This cannot be undone."
                            confirmLabel="Delete comment"
                            dismissLabel="Keep it"
                            pendingLabel="Deleting…"
                            onConfirm={() => remove(comment.id)}
                          />
                        )}
                      </>
                    ) : loggedIn ? (
                      <>
                        <ReportButton contentType="comment" contentId={comment.id} />
                        {adminActions(comment.id)}
                      </>
                    ) : status === "loading" ? null : (
                      <GuestAction label="Report" icon={<Flag aria-hidden="true" />} />
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {loggedIn ? (
        <CommentForm label="Add a comment" submitLabel="Post comment" onSubmit={add} />
      ) : status === "loading" ? null : (
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <span>Log in to like, comment or report.</span>
          <GuestAction label="Comment" icon={<MessageSquare aria-hidden="true" />} />
        </div>
      )}
    </section>
  );
}
