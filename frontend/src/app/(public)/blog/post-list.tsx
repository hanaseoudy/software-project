// BLG-02 / BLG-09 / GEN-04 / GEN-05: one page of published posts, in the order the backend returns
// them (newest first, or by likes + comments when searching). No hooks, so the server page renders it.

import { FileText, Heart, MessageCircle, Tag } from "lucide-react";
import Link from "next/link";

import { EmptyState } from "@/components/feedback";
import { Pagination } from "@/components/pagination";
import { buttonVariants } from "@/components/ui/button";
import type { Paginated } from "@/lib/api";

import { BLOG_PATH, blogHref, formatPostDate, hasFilters, plural, type BlogFilters, type BlogPostSummary } from "./blog-query";
import { PostImage } from "./post-image";

interface Props {
  data: Paginated<BlogPostSummary>;
  filters: BlogFilters;
}

export function PostList({ data, filters }: Props) {
  const pagination = (
    <Pagination
      page={data.page}
      totalPages={data.totalPages}
      label="Blog pages"
      getPageHref={(page) => blogHref(filters, page)}
    />
  );

  if (data.items.length === 0) {
    if (data.total > 0) {
      // ?page= is past the last page
      return (
        <>
          <EmptyState
            title="This page is empty"
            message={`There ${data.totalPages === 1 ? "is 1 page" : `are ${data.totalPages} pages`} of posts.`}
            action={
              <Link href={blogHref(filters)} className={buttonVariants()}>
                Go to the first page
              </Link>
            }
          />
          {pagination}
        </>
      );
    }
    return hasFilters(filters) ? (
      <EmptyState
        variant="search"
        title="No results"
        message="No published posts match your search or tag. Try other words or clear the filters."
        action={
          <Link href={BLOG_PATH} className={buttonVariants()}>
            Clear filters
          </Link>
        }
      />
    ) : (
      <EmptyState icon={FileText} title="No posts yet" message="Published travel stories will appear here." />
    );
  }

  return (
    <section aria-labelledby="posts-heading" className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <h2 id="posts-heading" className="text-2xl">
          {filters.search ? "Search results" : "Latest posts"}
        </h2>
        <p role="status" aria-live="polite" className="font-heading">
          {plural(data.total, "post")} found
        </p>
        <p className="text-sm">
          {filters.search
            ? "Most liked and commented first; newer posts first when tied."
            : "Newest posts first."}
        </p>
      </div>
      <ul aria-labelledby="posts-heading" className="flex flex-col gap-4">
        {data.items.map((post) => (
          <li key={post.id}>
            <PostCard post={post} tagHref={(tag) => blogHref({ search: filters.search, tag })} />
          </li>
        ))}
      </ul>
      {pagination}
    </section>
  );
}

/**
 * The fields a post card shows. Author, excerpt and images are optional because
 * GET /api/tags/:tag/posts (BLG-08, the tag page) does not return them.
 */
export type PostCardPost = Pick<BlogPostSummary, "id" | "title" | "createdAt" | "tags" | "likesCount" | "commentsCount"> &
  Partial<Pick<BlogPostSummary, "author" | "excerpt" | "images">>;

interface PostCardProps {
  post: PostCardPost;
  /** Where a tag chip leads. Default: the /blog tag filter. */
  tagHref?: (tag: string) => string;
}

/** One post in a list: a link to the post, its date, tags and counts, plus author, excerpt and image when given. */
export function PostCard({ post, tagHref = (tag) => blogHref({ tag }) }: PostCardProps) {
  return (
    <article className="flex flex-col overflow-hidden rounded-base border-2 border-border bg-secondary-background shadow-shadow sm:flex-row">
      {post.images && (
        <div className="flex h-44 shrink-0 border-b-2 border-border bg-background sm:h-auto sm:min-h-44 sm:w-56 sm:border-r-2 sm:border-b-0">
          <PostImage src={post.images[0]} />
        </div>
      )}
      <div className="flex min-w-0 flex-1 flex-col gap-3 p-4">
        <h3 className="text-xl [overflow-wrap:anywhere]">
          <Link href={`/blog/${encodeURIComponent(post.id)}`} className="underline-offset-4 hover:underline">
            {post.title}
          </Link>
        </h3>
        <p className="text-sm">
          {post.author && <>By {post.author.name} · </>}
          <time dateTime={post.createdAt}>{formatPostDate(post.createdAt)}</time>
        </p>
        {post.excerpt !== undefined && <p className="[overflow-wrap:anywhere]">{post.excerpt}</p>}
        {post.tags.length > 0 && (
          <ul aria-label={`Tags of ${post.title}`} className="flex flex-wrap gap-2">
            {post.tags.map((tag) => (
              <li key={tag}>
                <Link
                  href={tagHref(tag)}
                  aria-label={`Show posts tagged ${tag}`}
                  className={buttonVariants({ variant: "neutral", size: "xs" })}
                >
                  <Tag aria-hidden="true" />
                  {tag}
                </Link>
              </li>
            ))}
          </ul>
        )}
        <p className="flex flex-wrap gap-4 text-sm">
          <span className="flex items-center gap-1">
            <Heart aria-hidden="true" className="size-4" />
            {plural(post.likesCount, "like")}
          </span>
          <span className="flex items-center gap-1">
            <MessageCircle aria-hidden="true" className="size-4" />
            {plural(post.commentsCount, "comment")}
          </span>
        </p>
      </div>
    </article>
  );
}
