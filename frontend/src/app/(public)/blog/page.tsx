import type { Metadata } from "next";

import { ErrorState } from "@/components/feedback";
import { isApiError, type FieldErrors, type Paginated } from "@/lib/api";
import { serverFetch } from "@/lib/api/server";

import { BLOG_PATH, TAGS_PATH, blogHref, parseBlogParams, postsPath, type BlogPostSummary, type TagSummary } from "./blog-query";
import { ActiveFilters, TagFilter } from "./filters";
import { PostList } from "./post-list";
import { SearchForm } from "./search-form";

// BLG-1 (BLG-02, BLG-08, BLG-09, GEN-04, GEN-05): /blog, open to guests and registered users.
// PDF §9 "Blog Listing / Search": Dynamic SSR. The list depends on the URL (page, tag, search) and on
// new posts, likes and comments, so it is rendered on the server for every request and never cached.
// GET /api/posts is public; serverFetch forwards the login cookie when there is one. Ordering, search
// and tag filtering are the backend's, so every page of 10 is right. ApiError is never re-thrown
// (frontend/README.md, "Errors in Server Components").
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Blog",
  description: "Read, search and filter travel stories published by our community.",
};

type SearchParams = Record<string, string | string[] | undefined>;

type Loaded<T> = { ok: true; data: T } | { ok: false; error: unknown };

async function load<T>(path: string): Promise<Loaded<T>> {
  try {
    return { ok: true, data: await serverFetch<T>(path) };
  } catch (error) {
    return { ok: false, error };
  }
}

export default async function BlogPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const { filters, page, errors } = parseBlogParams(await searchParams);
  const [posts, tags] = await Promise.all([
    load<Paginated<BlogPostSummary>>(postsPath(filters, page)),
    load<Paginated<TagSummary>>(TAGS_PATH),
  ]);

  // GEN-02: a 400 names the invalid field; show it next to the search box and as the error message.
  const rejected = !posts.ok && isApiError(posts.error) && posts.error.status === 400 ? posts.error : null;
  const formErrors: FieldErrors = { ...errors, ...rejected?.fieldErrors };

  return (
    <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-6 px-4 py-10">
      <header className="flex flex-col gap-2">
        <h1 className="text-3xl sm:text-4xl">Blog</h1>
        <p>Travel stories from our community. Search them or pick a tag.</p>
      </header>

      {/* key: a new URL starts the search box again from that URL's value. */}
      <SearchForm key={blogHref(filters)} search={filters.search ?? ""} tag={filters.tag} errors={formErrors} />
      {errors.tag && (
        <p role="alert" className="font-heading text-main">
          {errors.tag[0]}. The tag filter was not applied.
        </p>
      )}
      <TagFilter tags={tags.ok ? tags.data : null} filters={filters} />
      <ActiveFilters filters={filters} />

      {rejected ? (
        <ErrorState
          title="We couldn't use these filters"
          message={Object.values(rejected.fieldErrors).flat().join(" ") || rejected.message}
          backHref={BLOG_PATH}
          backLabel="Clear filters"
        />
      ) : !posts.ok ? (
        <ErrorState
          title="We couldn't load the posts"
          message={isApiError(posts.error) ? posts.error.message : "Something went wrong. Please try again."}
          backHref={blogHref(filters, page)}
          backLabel="Try again"
        />
      ) : (
        <PostList data={posts.data} filters={filters} />
      )}
    </main>
  );
}
