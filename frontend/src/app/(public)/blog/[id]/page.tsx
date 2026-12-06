import type { Metadata } from "next";

import { ErrorState } from "@/components/feedback";
import { isApiError } from "@/lib/api/errors";

import { DraftFallback } from "./draft-fallback";
import { PostArticle } from "./post-article";
import { getPublicPost, type BlogPost } from "./post-api";
import { PostInteractions } from "./post-interactions";

// BLG-02 (with BLG-05, BLG-06, BLG-07, GEN-09, ACC-10): /blog/[id] for guests and users.
// PDF §9: the published post is ISR / static (cached, refreshed at most every minute, the
// same for everyone); likes and comments are client components that load the reader's own
// state (likedByMe) with the login cookie. Hidden posts and other people's drafts are 404 (GEN-10).
export const revalidate = 60; // seconds; the same as POST_REVALIDATE_SECONDS (Next.js needs a literal here)

// No post is built ahead of time: each post page is built the first time it is opened and
// then served from the cache (ISR), instead of being rendered again for every request.
export async function generateStaticParams(): Promise<{ id: string }[]> {
  return [];
}

type Props = { params: Promise<{ id: string }> };

async function load(id: string): Promise<{ post: BlogPost } | { missing: true } | { error: unknown }> {
  try {
    return { post: await getPublicPost(id) };
  } catch (error) {
    if (isApiError(error) && error.status === 404) return { missing: true };
    return { error };
  }
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const result = await load((await params).id);
  if (!("post" in result)) return { title: "Blog post" };
  const { post } = result;
  const description = post.content.replace(/\s+/g, " ").trim().slice(0, 160);
  return { title: post.title, description, openGraph: { title: post.title, description, type: "article" } };
}

export default async function BlogPostPage({ params }: Props) {
  const { id } = await params;
  const result = await load(id);

  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-8 px-4 py-10">
      {"post" in result ? (
        <>
          <PostArticle post={result.post} />
          <PostInteractions initial={result.post} />
        </>
      ) : "missing" in result ? (
        // the logged-in author's own draft, or "not found" (checked in the browser)
        <DraftFallback id={id} />
      ) : (
        <ErrorState
          title="We couldn't load this post"
          message={isApiError(result.error) ? result.error.message : "Something went wrong. Please try again."}
          backHref="/blog"
          backLabel="Back to the blog"
        />
      )}
    </main>
  );
}
