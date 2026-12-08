"use client";

// HTL-23 (GEN-03): the guest's rating and review of a Completed reservation, on /bookings/hotels/[id].
//   POST   /api/hotel-bookings/:id/review   { rating, comment? }   one per reservation
//   PATCH  /api/reviews/:id                  { rating, comment }    comment null removes the text
//   DELETE /api/reviews/:id                  after the confirm dialog (GEN-03)
// The hotel's average rating is recalculated by the backend. Field errors from the backend are
// shown next to their field (GEN-02); other messages (e.g. 409 "already has a review") above
// the button.

import { Star } from "lucide-react";
import { useState, type FormEvent } from "react";

import { ConfirmDialog } from "@/components/dialogs";
import { Spinner, useToast } from "@/components/feedback";
import { FormField } from "@/components/forms";
import { Button } from "@/components/ui/button";
import { apiFetch, isApiError, type FieldErrors } from "@/lib/api";

import { RATINGS, REVIEW_COMMENT_MAX_LENGTH, reservationPath, validateReview, type Review } from "./reservation-details-data";

const textareaClass =
  "flex min-h-28 w-full rounded-base border-2 border-border bg-secondary-background px-3 py-2 text-sm font-base text-foreground placeholder:text-foreground/50 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:cursor-not-allowed disabled:opacity-50";

function Stars({ rating }: { rating: number }) {
  return (
    <span className="flex items-center gap-1" aria-label={`${rating} out of 5 stars`} role="img">
      {RATINGS.map((value) => (
        <Star
          key={value}
          aria-hidden="true"
          className={value <= rating ? "size-5 fill-mustard text-foreground" : "size-5 text-foreground"}
        />
      ))}
    </span>
  );
}

function ReviewForm({
  reservationId,
  review,
  onSaved,
  onCancel,
}: {
  reservationId: string;
  /** Set when editing an existing review. */
  review: Review | null;
  onSaved: (review: Review) => void;
  onCancel?: () => void;
}) {
  const toast = useToast();
  const [rating, setRating] = useState<number | null>(review?.rating ?? null);
  const [comment, setComment] = useState(review?.comment ?? "");
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);
    const clientErrors = validateReview(rating, comment);
    setErrors(clientErrors);
    if (Object.keys(clientErrors).length > 0 || rating === null) return;

    const text = comment.trim();
    setSaving(true);
    try {
      const saved = review
        ? await apiFetch<Review>(`/reviews/${encodeURIComponent(review.id)}`, {
            method: "PATCH",
            json: { rating, comment: text ? text : null },
          })
        : await apiFetch<Review>(`${reservationPath(reservationId)}/review`, {
            method: "POST",
            json: text ? { rating, comment: text } : { rating },
          });
      toast.success(review ? "Review updated" : "Thank you for your review");
      onSaved(saved);
    } catch (error) {
      if (isApiError(error) && Object.keys(error.fieldErrors).length > 0) {
        setErrors(error.fieldErrors);
        const other = Object.entries(error.fieldErrors)
          .filter(([key]) => key !== "rating" && key !== "comment")
          .flatMap(([, messages]) => messages);
        if (other.length > 0) setFormError(other.join(" "));
      } else {
        setFormError(isApiError(error) ? error.message : "We couldn't save your review. Please try again.");
      }
    } finally {
      setSaving(false);
    }
  }

  return (
    <form noValidate onSubmit={handleSubmit} className="flex flex-col gap-4" aria-busy={saving || undefined}>
      <fieldset className="flex flex-col gap-2" aria-describedby={errors.rating ? "rating-error" : undefined}>
        <legend className="mb-2 font-heading">
          Rating <span aria-hidden="true">*</span>
        </legend>
        <div className="flex flex-wrap gap-2">
          {RATINGS.map((value) => (
            <label
              key={value}
              className="flex cursor-pointer items-center gap-2 rounded-base border-2 border-border bg-secondary-background px-3 py-2 text-sm has-[:checked]:bg-mustard has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring"
            >
              <input
                type="radio"
                name="rating"
                value={value}
                checked={rating === value}
                disabled={saving}
                onChange={() => setRating(value)}
                className="accent-main"
              />
              {value} {value === 1 ? "star" : "stars"}
            </label>
          ))}
        </div>
        {errors.rating && (
          <p id="rating-error" className="text-sm font-heading text-main">
            {errors.rating.join(" ")}
          </p>
        )}
      </fieldset>

      <FormField
        name="comment"
        label="Review (optional)"
        errors={errors}
        hint={`${comment.length}/${REVIEW_COMMENT_MAX_LENGTH} characters`}
      >
        {(props) => (
          <textarea
            {...props}
            value={comment}
            maxLength={REVIEW_COMMENT_MAX_LENGTH}
            disabled={saving}
            className={textareaClass}
            onChange={(event) => setComment(event.target.value)}
          />
        )}
      </FormField>

      {formError && (
        <p role="alert" className="font-heading text-main">
          {formError}
        </p>
      )}

      <div className="flex flex-wrap gap-3">
        <Button type="submit" disabled={saving}>
          {saving && <Spinner />}
          {review ? "Save changes" : "Submit review"}
        </Button>
        {onCancel && (
          <Button type="button" variant="secondary" onClick={onCancel} disabled={saving}>
            Cancel
          </Button>
        )}
      </div>
    </form>
  );
}

export function ReviewPanel({ reservationId, initialReview }: { reservationId: string; initialReview: Review | null }) {
  const toast = useToast();
  const [review, setReview] = useState<Review | null>(initialReview);
  const [editing, setEditing] = useState(false);

  async function remove(current: Review) {
    await apiFetch(`/reviews/${encodeURIComponent(current.id)}`, { method: "DELETE" });
    setReview(null);
    setEditing(false);
    toast.success("Review deleted");
  }

  return (
    <section
      aria-labelledby="review-heading"
      className="flex flex-col gap-3 rounded-base border-2 border-border bg-background p-4 shadow-shadow"
    >
      <h2 id="review-heading" className="text-2xl">
        Your review
      </h2>

      {!review && (
        <>
          <p className="text-sm">How was your stay? Rate it from 1 to 5 and, if you like, tell other travellers about it.</p>
          <ReviewForm reservationId={reservationId} review={null} onSaved={setReview} />
        </>
      )}

      {review && editing && (
        <ReviewForm
          reservationId={reservationId}
          review={review}
          onSaved={(saved) => {
            setReview(saved);
            setEditing(false);
          }}
          onCancel={() => setEditing(false)}
        />
      )}

      {review && !editing && (
        <div className="flex flex-col gap-3">
          <Stars rating={review.rating} />
          {review.comment ? (
            <p className="whitespace-pre-line [overflow-wrap:anywhere]">{review.comment}</p>
          ) : (
            <p className="text-sm">No review text.</p>
          )}
          <div className="flex flex-wrap gap-3">
            <Button variant="secondary" onClick={() => setEditing(true)}>
              Edit review
            </Button>
            <ConfirmDialog
              trigger={<Button variant="neutral">Delete review</Button>}
              title="Delete your review?"
              description="Your rating and review are removed from the hotel page and its average rating is updated. You can write a new review afterwards."
              confirmLabel="Delete review"
              dismissLabel="Keep review"
              pendingLabel="Deleting your review…"
              onConfirm={() => remove(review)}
            />
          </div>
        </div>
      )}
    </section>
  );
}
