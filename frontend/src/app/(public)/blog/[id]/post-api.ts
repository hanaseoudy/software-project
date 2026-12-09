// BLG-02: GET /api/posts/:id, the post page data (BLG-05 comments oldest first, BLG-06 likes).
// A plain module (no "use client"): the server page and the client parts share these types.

import { getBackendUrl } from "@/lib/api/backend-url";
import { readBody, toApiError } from "@/lib/api/errors";
import { toApiPath } from "@/lib/api/request";

export interface PostAuthor {
  /** null for a deleted user */
  id: string | null;
  name: string;
}

export interface PostComment {
  id: string;
  author: PostAuthor;
  text: string;
  createdAt: string;
}

export interface BlogPost {
  id: string;
  title: string;
  author: PostAuthor;
  createdAt: string;
  content: string;
  tags: string[];
  images: string[];
  likesCount: number;
  /** BLG-06: whether the logged-in user liked it (always false for a guest). */
  likedByMe: boolean;
  /** Visible comments, oldest first (BLG-05). */
  comments: PostComment[];
  /** Only when the author opens their own draft. */
  status?: "draft" | "published";
  /** BLG-10: only for the post's author: the images with the ids that removing one needs. */
  imageItems?: { id: string; url: string }[];
  /** GEN-10: only when an admin hid the post; only its author and admins receive it. */
  hidden?: boolean;
}

/** BLG-05: the backend trims the text and accepts 1 to 500 characters. */
export const COMMENT_MAX_LENGTH = 500;

/** PDF §9: the published post is static and refreshed at most every minute (ISR). */
export const POST_REVALIDATE_SECONDS = 60;

/**
 * The published post as a guest sees it, for the static (ISR) page: no cookies are sent,
 * so the page can be cached and shared by everyone. Viewer-specific parts (likedByMe, the
 * author's own draft) are loaded in the browser with the API client.
 */
export async function getPublicPost(id: string): Promise<BlogPost> {
  const response = await fetch(getBackendUrl() + toApiPath(`/posts/${encodeURIComponent(id)}`), {
    headers: { Accept: "application/json" },
    next: { revalidate: POST_REVALIDATE_SECONDS },
  });
  const body = await readBody(response);
  if (!response.ok) throw toApiError(response.status, body);
  return body as BlogPost;
}

export function authorHref(author: PostAuthor): string | null {
  return author.id ? `/authors/${encodeURIComponent(author.id)}` : null;
}

export function tagHref(tag: string): string {
  return `/blog/tags/${encodeURIComponent(tag)}`;
}

/** "9 Nov 2026, 14:00" in the reader's own time zone. */
export function formatPostDate(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "" : date.toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" });
}

/** Identifies who is viewing (one user id, a guest, or still loading), to reset per-user state when it changes. */
export function viewerKey(status: string, userId: string | undefined): string {
  return status === "authenticated" && userId ? `user:${userId}` : status;
}
