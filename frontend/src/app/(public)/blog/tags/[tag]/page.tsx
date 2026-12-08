import { ArrowLeft, Tag } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { EmptyState, ErrorState } from "@/components/feedback";
import { Pagination, parsePageParam } from "@/components/pagination";
import { buttonVariants } from "@/components/ui/button";
import { isApiError, type Paginated } from "@/lib/api";
import { serverFetch } from "@/lib/api/server";

import { tagHref } from "../../[id]/post-api";
import { BLOG_PATH, plural } from "../../blog-query";
import { PostCard } from "../../post-list";
import { decodeTag, tagPageHref, tagPostsPath, toPostCard, type TagPostSummary } from "./tag-posts";

// BLG-2 (BLG-08, GEN-04, GEN-05): /blog/tags/[tag], open to guests and registered users. Clicking a tag
// (on /blog/[id]) lists the published posts with that tag, newest first, 10 per page.
// PDF §9 (ticket): Dynamic SSR. The list depends on the URL (tag, page) and changes with every new
// post, so it is rendered on the server for every request and never cached. GET /api/tags/:tag/posts
// is public; serverFetch forwards the login cookie when there is one, like /blog. An unknown tag is
// a 200 with no posts (no 404). ApiError is never re-thrown (frontend/README.md).
export const dynamic = "force-dynamic";

type Props = {
  params: Promise<{ tag: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const tag = decodeTag((await params).tag);
  return { title: `Posts tagged ${tag}`, description: `Published travel stories tagged ${tag}.` };
}

async function load(tag: string, page: number): Promise<{ ok: true; data: Paginated<TagPostSummary> } | { ok: false; error: unknown }> {
  try {
    return { ok: true, data: await serverFetch<Paginated<TagPostSummary>>(tagPostsPath(tag, page)) };
  } catch (error) {
    return { ok: false, error };
  }
}

export default async function TagPage({ params, searchParams }: Props) {
  const tag = decodeTag((await params).tag);
  const page = parsePageParam((await searchParams).page);
  const posts = await load(tag, page);

  return (
    <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-6 px-4 py-10">
      <header className="flex flex-col items-start gap-3">
        <Link href={BLOG_PATH} className={buttonVariants({ variant: "neutral", size: "sm" })}>
          <ArrowLeft aria-hidden="true" />
          All posts
        </Link>
        <h1 className="text-3xl [overflow-wrap:anywhere] sm:text-4xl">Posts tagged {tag}</h1>
      </header>
      <TagPosts tag={tag} page={page} posts={posts} />
    </main>
  );
}

function TagPosts({ tag, page, posts }: { tag: string; page: number; posts: Awaited<ReturnType<typeof load>> }) {
  if (!posts.ok) {
    // GEN-02: a 400 names the invalid field (for example a tag over 30 characters).
    if (isApiError(posts.error) && posts.error.status === 400) {
      return (
        <ErrorState
          title="We couldn't use this tag"
          message={Object.values(posts.error.fieldErrors).flat().join(" ") || posts.error.message}
          backHref={BLOG_PATH}
          backLabel="Browse all posts"
        />
      );
    }
    return (
      <ErrorState
        title="We couldn't load the posts"
        message={isApiError(posts.error) ? posts.error.message : "Something went wrong. Please try again."}
        backHref={tagPageHref(tag, page)}
        backLabel="Try again"
      />
    );
  }

  const { data } = posts;
  const pagination = (
    <Pagination
      page={data.page}
      totalPages={data.totalPages}
      label="Tag pages"
      getPageHref={(target) => tagPageHref(tag, target)}
    />
  );

  if (data.total === 0) {
    return (
      <EmptyState
        icon={Tag}
        title="No posts with this tag yet"
        message="No published posts have this tag. Browse all posts to find other stories."
        action={
          <Link href={BLOG_PATH} className={buttonVariants()}>
            Browse all posts
          </Link>
        }
      />
    );
  }

  if (data.items.length === 0) {
    // ?page= is past the last page
    return (
      <>
        <EmptyState
          title="This page is empty"
          message={`There ${data.totalPages === 1 ? "is 1 page" : `are ${data.totalPages} pages`} of posts with this tag.`}
          action={
            <Link href={tagPageHref(tag)} className={buttonVariants()}>
              Go to the first page
            </Link>
          }
        />
        {pagination}
      </>
    );
  }

  return (
    <section aria-labelledby="tag-posts-heading" className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <h2 id="tag-posts-heading" className="text-2xl">
          Latest posts
        </h2>
        <p className="font-heading">{plural(data.total, "post")} with this tag. Newest posts first.</p>
      </div>
      <ul aria-labelledby="tag-posts-heading" className="flex flex-col gap-4">
        {data.items.map((post) => (
          <li key={post.id}>
            <PostCard post={toPostCard(post)} tagHref={tagHref} />
          </li>
        ))}
      </ul>
      {pagination}
    </section>
  );
}
