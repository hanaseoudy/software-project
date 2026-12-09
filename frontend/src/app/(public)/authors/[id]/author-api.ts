// BLG-12: GET /api/authors/:id, the public author page data (name, join date, published posts, public
// itineraries). A plain module (no "use client"): the server page and the client post pages share it.

import type { Paginated } from "@/lib/api";
import { getBackendUrl } from "@/lib/api/backend-url";
import { readBody, toApiError } from "@/lib/api/errors";
import { toApiPath } from "@/lib/api/request";

import type { BlogPostSummary } from "../../blog/blog-query";

/** BLG-12 / ITN-20: one public itinerary (ItineraryCardDto). `countries` are country codes. */
export interface AuthorItinerary {
  id: string;
  title: string;
  countries: string[];
  /** A date without a time, "2027-02-10". */
  startDate: string;
  updatedAt: string;
}

/** BLG-12: AuthorPageDto. Only the display name and join date of the author; no private fields. */
export interface AuthorPage {
  authorId: string;
  name: string;
  joinDate: string;
  /** Published posts, newest first, 10 per page (GEN-05): the same items as GET /api/posts. */
  posts: Paginated<BlogPostSummary>;
  /** Up to 10 public itineraries, most recently updated first (not paginated). */
  publicItineraries: AuthorItinerary[];
}

/** PDF §9 "Public author page": static (ISR), refreshed at most every minute, like /blog/[id]. */
export const AUTHOR_REVALIDATE_SECONDS = 60;

/** GET /api/authors/:id, or one page of its posts (`?page=` only above page 1). The id is encoded once. */
export function authorPath(id: string, page = 1): string {
  const path = `/authors/${encodeURIComponent(id)}`;
  return page > 1 ? `${path}?page=${page}` : path;
}

/**
 * The author page as a guest sees it, for the static (ISR) page. Like getPublicPost on /blog/[id], it
 * sends no cookies: serverFetch reads cookies(), which would make the page dynamic.
 */
export async function getAuthorPage(id: string): Promise<AuthorPage> {
  const response = await fetch(getBackendUrl() + toApiPath(authorPath(id)), {
    headers: { Accept: "application/json" },
    next: { revalidate: AUTHOR_REVALIDATE_SECONDS },
  });
  const body = await readBody(response);
  if (!response.ok) throw toApiError(response.status, body);
  return body as AuthorPage;
}

// The shared country list (@/components/reference-data) is loaded from the API at runtime, which this static
// page must not do, so the names come from the built-in Intl data. The locale is fixed, so the text never
// depends on the visitor's browser language.
const regionNames = new Intl.DisplayNames(["en"], { type: "region", fallback: "code" });

/**
 * ITN-20: an itinerary's country codes as English names, in the endpoint's order ("EG" → "Egypt").
 * A code that is unknown or not two letters is shown as it is (trimmed); a blank one is left out.
 */
export function countryNames(codes: string[]): string[] {
  return codes
    .map((code) => (typeof code === "string" ? code.trim() : ""))
    .filter((code) => code !== "")
    .map((code) => {
      if (!/^[A-Za-z]{2}$/.test(code)) return code;
      const upper = code.toUpperCase();
      const name = regionNames.of(upper);
      return name && name !== upper ? name : code;
    });
}

/** ITN-20: the public itinerary page (/explore/[id], built by its own ticket). */
export function exploreHref(id: string): string {
  return `/explore/${encodeURIComponent(id)}`;
}
