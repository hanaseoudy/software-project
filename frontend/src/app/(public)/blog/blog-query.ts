// BLG-1 (BLG-02, BLG-08, BLG-09, GEN-05): the /blog list keeps page, tag and search in the URL, so a
// search can be shared, reloaded and paged. The limits are the backend's own (GET /api/posts,
// ListPostsQueryDto and TagParamDto): search trimmed, 1 to 100 characters; tag trimmed and lowercase,
// 1 to 30 characters; page a whole number of at least 1. A value outside them is never sent.

import { pageHref, parsePageParam } from "@/components/pagination";
import type { FieldErrors } from "@/lib/api";

export const BLOG_PATH = "/blog";
export const SEARCH_MAX_LENGTH = 100;
export const TAG_MAX_LENGTH = 30;

/** BLG-02: PublicAuthorDto. `id` is null for a deleted user. */
export interface PostAuthor {
  id: string | null;
  name: string;
}

/** BLG-02: one post in GET /api/posts (PublicPostSummaryDto). */
export interface BlogPostSummary {
  id: string;
  title: string;
  author: PostAuthor;
  createdAt: string;
  /** First 200 characters of the body. */
  excerpt: string;
  tags: string[];
  /** Image URLs (/api/uploads/...). */
  images: string[];
  likesCount: number;
  commentsCount: number;
}

/** BLG-08: one tag in GET /api/tags (TagSummaryDto), most used first. */
export interface TagSummary {
  name: string;
  postsCount: number;
}

export interface BlogFilters {
  search?: string;
  tag?: string;
}

type Params = Record<string, string | string[] | undefined>;

const first = (value: string | string[] | undefined): string => (Array.isArray(value) ? (value[0] ?? "") : (value ?? ""));

// The backend's MaxLength counts characters, not UTF-16 code units.
const characters = (text: string): number => Array.from(text).length;

/**
 * The filters and page in a /blog URL. Missing or empty values are left out. A value over the
 * backend's limit is left out too, and `errors` says why, with the backend's message (GEN-02).
 */
export function parseBlogParams(params: Params): { filters: BlogFilters; page: number; errors: FieldErrors } {
  const filters: BlogFilters = {};
  const errors: FieldErrors = {};

  const search = first(params.search).trim();
  if (characters(search) > SEARCH_MAX_LENGTH) errors.search = [`Search must be at most ${SEARCH_MAX_LENGTH} characters`];
  else if (search) filters.search = search;

  const tag = first(params.tag).trim().toLowerCase();
  if (characters(tag) > TAG_MAX_LENGTH) errors.tag = [`Tag must be at most ${TAG_MAX_LENGTH} characters`];
  else if (tag) filters.tag = tag;

  return { filters, page: parsePageParam(params.page), errors };
}

export function hasFilters(filters: BlogFilters): boolean {
  return Boolean(filters.search || filters.tag);
}

/** The /blog URL for these filters. Page 1 (the default) has no `?page=`, so a new filter starts on page 1. */
export function blogHref(filters: BlogFilters, page = 1): string {
  return pageHref(BLOG_PATH, { search: filters.search, tag: filters.tag }, page);
}

/** GET /api/posts for these filters and page. */
export function postsPath(filters: BlogFilters, page: number): string {
  const query = new URLSearchParams();
  if (filters.search) query.set("search", filters.search);
  if (filters.tag) query.set("tag", filters.tag);
  query.set("page", String(page));
  return `/posts?${query.toString()}`;
}

/** GET /api/tags: the first page holds the 10 most used tags. */
export const TAGS_PATH = "/tags";

/** "9 Nov 2026". UTC, so the server and the browser show the same day. */
export function formatPostDate(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? ""
    : date.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
}

export function plural(count: number, one: string, many = `${one}s`): string {
  return `${count} ${count === 1 ? one : many}`;
}
