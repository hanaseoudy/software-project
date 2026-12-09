"use client";

// BLG-12 / GEN-05: the author's published posts, newest first, 10 per page. Page 1 comes from the static
// (ISR) page; pages 2 and up are loaded in the browser with GET /api/authors/:id?page=N, because reading
// ?page= on the server would make the page dynamic (PDF §9: the author page is ISR / static). The
// server-rendered first page is kept as it is and shown again for page 1 without a request.

import { FileText } from "lucide-react";
import Link from "next/link";
import { useRef, useState } from "react";

import { EmptyState, ErrorState, LoadingState } from "@/components/feedback";
import { Pagination } from "@/components/pagination";
import { buttonVariants } from "@/components/ui/button";
import { apiFetch, type Paginated } from "@/lib/api";

import { tagHref } from "../../blog/[id]/post-api";
import { BLOG_PATH, plural, type BlogPostSummary } from "../../blog/blog-query";
import { PostCard } from "../../blog/post-list";
import { authorPath, type AuthorPage } from "./author-api";

interface Props {
  authorId: string;
  /** Page 1, rendered on the server. */
  initial: Paginated<BlogPostSummary>;
}

export function AuthorPosts({ authorId, initial }: Props) {
  const [posts, setPosts] = useState(initial);
  const [loadingPage, setLoadingPage] = useState<number | null>(null);
  const [failed, setFailed] = useState<{ page: number; error: unknown } | null>(null);
  const [announcement, setAnnouncement] = useState("");
  const heading = useRef<HTMLHeadingElement>(null);

  async function showPage(page: number) {
    setLoadingPage(page);
    setFailed(null);
    try {
      const next = page === 1 ? initial : (await apiFetch<AuthorPage>(authorPath(authorId, page))).posts;
      setPosts(next);
      setAnnouncement(`Showing page ${next.page} of ${next.totalPages}`);
      heading.current?.focus();
    } catch (error) {
      setFailed({ page, error });
    } finally {
      setLoadingPage(null);
    }
  }

  return (
    <section aria-labelledby="author-posts-heading" className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <h2 id="author-posts-heading" ref={heading} tabIndex={-1} className="text-2xl">
          Published posts
        </h2>
        {posts.total > 0 && <p className="text-sm">{plural(posts.total, "post")}, newest first.</p>}
      </div>

      {initial.total === 0 ? (
        <EmptyState
          icon={FileText}
          headingLevel={3}
          title="No published posts yet"
          message="Travel stories by this author will appear here."
          action={
            <Link href={BLOG_PATH} className={buttonVariants()}>
              Browse the blog
            </Link>
          }
        />
      ) : (
        <>
          {failed ? (
            <ErrorState
              title="We couldn't load these posts"
              error={failed.error}
              onRetry={() => showPage(failed.page)}
              hideBack
            />
          ) : loadingPage !== null ? (
            <LoadingState variant="skeleton" rows={3} label={`Loading page ${loadingPage}…`} />
          ) : (
            <ul aria-labelledby="author-posts-heading" className="flex flex-col gap-4">
              {posts.items.map((post) => (
                <li key={post.id}>
                  <PostCard post={post} tagHref={tagHref} />
                </li>
              ))}
            </ul>
          )}
          <Pagination
            page={posts.page}
            totalPages={posts.totalPages}
            label="Post pages"
            disabled={loadingPage !== null}
            onPageChange={showPage}
          />
          {initial.totalPages > 1 && (
            <p role="status" aria-live="polite" className="sr-only">
              {announcement}
            </p>
          )}
        </>
      )}
    </section>
  );
}
