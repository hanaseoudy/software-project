// BLG-01 / BLG-08: the post form's checks, the same as the backend's CreatePostDto (GEN-13: the backend
// stays the authority). Title and body are trimmed and required, the title is at most 200 characters,
// a post has at most 5 tags of 1 to 30 characters, stored trimmed, lowercase and without duplicates.
// The messages are the backend's own, so a field shows the same text whichever side found the problem.

import type { FieldErrors } from "@/lib/api";

export const TITLE_MAX_LENGTH = 200;
export const MAX_TAGS = 5;
export const TAG_MAX_LENGTH = 30;

/** PostStatus in the backend's post schema. */
export type PostStatus = "draft" | "published";

/** What the form sends: the body of POST /api/posts (and of PATCH /api/posts/:id for the edit page). */
export interface PostFormValues {
  title: string;
  content: string;
  tags: string[];
}

/** PostImageResponseDto: an image already attached to a post. */
export interface PostImage {
  id: string;
  url: string;
}

// The backend's MaxLength counts characters, not UTF-16 code units.
const characters = (text: string): number => Array.from(text).length;

/** A tag as the backend stores it: trimmed and lowercase. */
export function normalizeTag(tag: string): string {
  return tag.trim().toLowerCase();
}

/**
 * Why `tag` cannot be added to `tags`, or null when it can. A duplicate is not an error: the backend
 * silently keeps one copy, so the form does the same ("duplicate").
 */
export function tagProblem(tag: string, tags: string[]): string | "duplicate" | null {
  if (!tag) return "Tags cannot be empty";
  if (characters(tag) > TAG_MAX_LENGTH) return `Each tag must be at most ${TAG_MAX_LENGTH} characters`;
  if (tags.includes(tag)) return "duplicate";
  if (tags.length >= MAX_TAGS) return `A post can have at most ${MAX_TAGS} tags`;
  return null;
}

/** The backend's checks of title and body (tags are checked as they are added). */
export function validatePost(values: PostFormValues): FieldErrors {
  const errors: FieldErrors = {};
  const title = values.title.trim();
  if (!title) errors.title = ["Title is required"];
  else if (characters(title) > TITLE_MAX_LENGTH) errors.title = [`Title must be at most ${TITLE_MAX_LENGTH} characters`];
  if (!values.content.trim()) errors.content = ["Body is required"];
  return errors;
}

/** Backend keys such as "tags.0" belong to the tags field. */
export function groupPostErrors(errors: FieldErrors): FieldErrors {
  const grouped: FieldErrors = {};
  for (const [key, messages] of Object.entries(errors)) {
    const field = key.startsWith("tags") ? "tags" : key;
    grouped[field] = [...(grouped[field] ?? []), ...messages];
  }
  return grouped;
}
