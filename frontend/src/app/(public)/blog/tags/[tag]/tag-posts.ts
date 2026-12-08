// BLG-2 (BLG-08 "tags are clickable to list matching posts"): GET /api/tags/:tag/posts and the
// /blog/tags/[tag] URLs. The backend trims and lowercases the tag and checks it (1 to 30
// characters, else 400), so the page sends the tag as it is in the URL and checks nothing itself.

import { pageHref } from "@/components/pagination";

import { tagHref } from "../../[id]/post-api";
import type { PostCardPost } from "../../post-list";

/** BLG-08: one post in GET /api/tags/:tag/posts (TagPostSummaryDto). `author` is the author's user id only. */
export interface TagPostSummary {
  id: string;
  title: string;
  author: string;
  tags: string[];
  status: "draft" | "published";
  likesCount: number;
  commentsCount: number;
  createdAt: string;
}

/**
 * The [tag] route segment as text. Next.js passes it percent-encoded ("c%2B%2B"), so it is
 * decoded once; a malformed escape (for example a lone "%") is kept as typed instead of crashing.
 */
export function decodeTag(segment: string): string {
  try {
    return decodeURIComponent(segment);
  } catch {
    return segment;
  }
}

/** GET /api/tags/:tag/posts?page=: the tag is encoded exactly once. */
export function tagPostsPath(tag: string, page: number): string {
  return `/tags/${encodeURIComponent(tag)}/posts?page=${page}`;
}

/** The URL of one page of the tag page. Page 1 has no `?page=`. */
export function tagPageHref(tag: string, page = 1): string {
  return pageHref(tagHref(tag), null, page);
}

/** The card shows only what this endpoint returns: no author name, excerpt or images. */
export function toPostCard(post: TagPostSummary): PostCardPost {
  return {
    id: post.id,
    title: post.title,
    createdAt: post.createdAt,
    tags: post.tags,
    likesCount: post.likesCount,
    commentsCount: post.commentsCount,
  };
}
