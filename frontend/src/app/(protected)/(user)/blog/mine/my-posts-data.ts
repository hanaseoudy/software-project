// BLG-03 (BLG-7): the data of /blog/mine and how the URL maps to the backend.
//
// GET /api/posts/mine?page=N (login cookie): the logged-in user's own posts, drafts
// included, newest first, 10 per page (GEN-05). The backend picks the author from the
// login cookie, so the page never sends a user id.

import { pageHref } from "@/components/pagination";
import type { Paginated } from "@/lib/api";

/** One item of GET /api/posts/mine (backend MyPostSummaryDto). */
export interface MyPostSummary {
  id: string;
  title: string;
  status: "draft" | "published";
  /** ISO date the post was created. */
  createdAt: string;
  likesCount: number;
  commentsCount: number;
  /** GEN-10: an admin hid the post; only its author and admins can open it. */
  hidden: boolean;
}

export type MyPostsPage = Paginated<MyPostSummary>;

export const MY_POSTS_HREF = "/blog/mine";
/** BLG-01: the new post page (BLG-5). */
export const NEW_POST_HREF = "/blog/new";

export const STATUS_LABELS: Record<MyPostSummary["status"], string> = {
  draft: "Draft",
  published: "Published",
};

/** URL of a page of the list. Page 1 is the default, so it has no ?page=. */
export function myPostsHref(page = 1): string {
  return pageHref(MY_POSTS_HREF, undefined, page);
}

/** Backend path of a page of the list. */
export function myPostsPath(page: number): string {
  return `/posts/mine?page=${page}`;
}

/** BLG-02: the post page. It also shows the author their own draft (BE-6). */
export function postHref(id: string): string {
  return `/blog/${encodeURIComponent(id)}`;
}

/** BLG-04: the editor of the author's own post (BLG-6). */
export function editPostHref(id: string): string {
  return `${postHref(id)}/edit`;
}
