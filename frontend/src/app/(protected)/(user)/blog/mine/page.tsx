import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { LoadingState } from "@/components/feedback";
import { parsePageParam } from "@/components/pagination";
import { buttonVariants } from "@/components/ui/button";

import { NEW_POST_HREF } from "./my-posts-data";
import { MyPostsList } from "./my-posts-list";

// BLG-7 (BLG-03, GEN-05): /blog/mine, registered users only (the (user) route group's
// RouteGuard; the backend returns only the caller's own posts). The user's posts, drafts
// included, from GET /api/posts/mine?page= (10 per page). The page lives in the URL
// (?page=2); an invalid value falls back to page 1.
// Dynamic SSR (PDF §9, "Blog Editor / Drafts"): private per-user data, drafts included,
// that changes with every edit, so it is rendered on each request and never cached.
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "My posts",
};

type SearchParams = Record<string, string | string[] | undefined>;

export default async function MyPostsPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const page = parsePageParam((await searchParams).page);

  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-4 py-10">
      {/* BLG-01: "Write a post" sits in the header, outside the Suspense boundary, so it
          shows in every state of the list: loading, populated, empty, error and any page. */}
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="flex flex-col gap-1">
          <h1 className="text-3xl sm:text-4xl">My posts</h1>
          <p>Your drafts and published posts, newest first. Edit a post or open its page.</p>
        </div>
        <Link href={NEW_POST_HREF} className={buttonVariants({ className: "self-start sm:self-auto" })}>
          Write a post
        </Link>
      </header>
      {/* A new key per page shows the loading state while the next page loads. */}
      <Suspense key={page} fallback={<LoadingState variant="skeleton" rows={3} label="Loading your posts…" />}>
        <MyPostsList page={page} />
      </Suspense>
    </main>
  );
}
