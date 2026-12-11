// BLG-08: the tag filter (GET /api/tags, most used first) and the active filters. Links only, so the
// server renders them and the back button works. Choosing or removing a filter starts on page 1 (GEN-05).

import { X } from "lucide-react";
import Link from "next/link";

import { buttonVariants } from "@/components/ui/button";
import type { Paginated } from "@/lib/api";
import { cn } from "@/lib/utils";

import { BLOG_PATH, blogHref, hasFilters, plural, type BlogFilters, type TagSummary } from "./blog-query";

const chipClass = "h-auto min-h-9 max-w-full whitespace-normal [overflow-wrap:anywhere]";

/** `tags` is null when GET /api/tags failed: the list still works, only the shortcuts are missing. */
export function TagFilter({ tags, filters }: { tags: Paginated<TagSummary> | null; filters: BlogFilters }) {
  return (
    <nav aria-labelledby="tag-filter-heading" className="flex flex-col gap-2">
      <h2 id="tag-filter-heading" className="text-xl">
        Filter by tag
      </h2>
      {tags === null ? (
        <p className="text-sm">Tags are unavailable right now. You can still pick a tag on a post.</p>
      ) : tags.items.length === 0 ? (
        <p className="text-sm">No tags yet.</p>
      ) : (
        <ul className="flex flex-wrap gap-2">
          {tags.items.map((tag) => {
            const active = tag.name === filters.tag;
            return (
              <li key={tag.name}>
                <Link
                  href={blogHref({ search: filters.search, tag: active ? undefined : tag.name })}
                  aria-current={active ? "true" : undefined}
                  className={cn(buttonVariants({ variant: active ? "default" : "neutral", size: "sm" }), chipClass)}
                >
                  {tag.name} ({plural(tag.postsCount, "post")})
                </Link>
              </li>
            );
          })}
        </ul>
      )}
      {tags && tags.totalPages > 1 && (
        <p className="text-sm">
          Showing the {tags.items.length} most used of {plural(tags.total, "tag")}. Every tag on a post is a filter too.
        </p>
      )}
    </nav>
  );
}

export function ActiveFilters({ filters }: { filters: BlogFilters }) {
  if (!hasFilters(filters)) return null;
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="font-heading">Active filters:</span>
      {filters.search && (
        <Link
          href={blogHref({ tag: filters.tag })}
          aria-label={`Remove search: ${filters.search}`}
          className={cn(buttonVariants({ variant: "neutral", size: "sm" }), chipClass)}
        >
          Search: {filters.search}
          <X aria-hidden="true" />
        </Link>
      )}
      {filters.tag && (
        <Link
          href={blogHref({ search: filters.search })}
          aria-label={`Remove tag: ${filters.tag}`}
          className={cn(buttonVariants({ variant: "neutral", size: "sm" }), chipClass)}
        >
          Tag: {filters.tag}
          <X aria-hidden="true" />
        </Link>
      )}
      <Link href={BLOG_PATH} className={buttonVariants({ variant: "secondary", size: "sm" })}>
        Clear filters
      </Link>
    </div>
  );
}
