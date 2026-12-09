"use client";

// GEN-10 / BLG-04: the static page only knows published, visible posts, so a 404 there can
// still be the logged-in author's own draft, or a hidden post that its author or an admin
// may see. This asks once with the login cookie; they see the post (read only), everyone
// else a "not found" message. The backend decides who gets which post.

import Link from "next/link";
import { useEffect, useState } from "react";

import { useCurrentUser } from "@/components/auth";
import { LoadingState } from "@/components/feedback";
import { buttonVariants } from "@/components/ui/button";
import { apiFetch } from "@/lib/api";

import { PostArticle } from "./post-article";
import { viewerKey, type BlogPost } from "./post-api";

// Keyed by the viewer: when the account changes, the old result (maybe the previous user's
// draft) is thrown away and the check runs again for the new viewer.
export function DraftFallback({ id }: { id: string }) {
  const { user, status } = useCurrentUser();
  return <ViewerDraftFallback key={viewerKey(status, user?.id)} id={id} />;
}

function ViewerDraftFallback({ id }: { id: string }) {
  const { status } = useCurrentUser();
  const [result, setResult] = useState<{ state: "loading" } | { state: "draft"; post: BlogPost } | { state: "missing" }>({ state: "loading" });

  useEffect(() => {
    if (status === "loading") return;
    let active = true;
    if (status !== "authenticated") {
      Promise.resolve().then(() => active && setResult({ state: "missing" }));
    } else {
      apiFetch<BlogPost>(`/posts/${encodeURIComponent(id)}`, { authRedirect: false }).then(
        (post) =>
          active &&
          setResult(post.status === "draft" || post.hidden ? { state: "draft", post } : { state: "missing" }),
        () => active && setResult({ state: "missing" }),
      );
    }
    return () => {
      active = false;
    };
  }, [id, status]);

  if (result.state === "loading") return <LoadingState label="Loading the post…" />;
  if (result.state === "draft") return <PostArticle post={result.post} />;
  return (
    <div role="status" className="flex flex-col items-start gap-3 rounded-base border-2 border-border bg-secondary-background p-5 text-foreground shadow-shadow">
      <h1 className="font-display text-2xl">Post not found</h1>
      <p className="text-sm">This post does not exist, was removed, or is not published.</p>
      <Link href="/blog" className={buttonVariants()}>
        Back to the blog
      </Link>
    </div>
  );
}
