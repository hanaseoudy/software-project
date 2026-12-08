import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { SessionRecovery } from "@/components/auth";
import { ErrorState } from "@/components/feedback";
import { isApiError, isUnauthorized } from "@/lib/api";
import { serverFetch } from "@/lib/api/server";
import type { BlogPost } from "@/app/(public)/blog/[id]/post-api";

import { editPostHref } from "../../mine/my-posts-data";
import { EditPost } from "./edit-post";

// BLG-6 (BLG-04, BLG-08, BLG-10, GEN-08, GEN-03): /blog/[id]/edit for registered users (the (user)
// layout's RouteGuard sends guests to /login; the backend's JwtAuthGuard and ownership check are the real
// checks). PDF §9 "Blog Editor / Drafts": Dynamic SSR + Client Components, like /blog/new: the post is
// loaded on the server for every request with the login cookie (serverFetch), so the author gets their own
// draft (BE-6), and the editor is a client component. GET /api/posts/:id answers 404 for an unknown or
// invalid id, a hidden post and someone else's draft; that is the not-found page. ApiError is never
// re-thrown (frontend/README.md, "Errors in Server Components").
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Edit post",
};

export default async function EditPostPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;

  let post: BlogPost;
  try {
    post = await serverFetch<BlogPost>(`/posts/${encodeURIComponent(id)}`);
  } catch (error) {
    if (isUnauthorized(error)) return <SessionRecovery />;
    if (isApiError(error) && error.status === 404) notFound();
    return (
      <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-4 py-10">
        <ErrorState
          title="We couldn't load this post"
          message={isApiError(error) ? error.message : undefined}
          backHref={editPostHref(id)}
          backLabel="Try again"
        />
      </main>
    );
  }

  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-4 py-10">
      <EditPost post={post} />
    </main>
  );
}
