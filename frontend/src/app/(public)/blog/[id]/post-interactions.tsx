"use client";

// BLG-02 / BLG-06 / GEN-09 / ACC-10: the live part of the post page (client components, PDF §9).
// - Logged in: loads the post again with the login cookie, to know whether this user liked it
//   (likedByMe) and to show the newest likes and comments, then Like / Unlike once
//   (POST / DELETE /api/posts/:id/like) and Report the post (shared <ReportButton />).
// - Admin (GEN-10): Hide or Delete the post directly (shared <AdminContentActions />).
// - Guest: Like, Comment and Report send them to /login and back to this page (ACC-10).

import { Flag, Heart } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import { useCurrentUser } from "@/components/auth";
import { Spinner, useToast } from "@/components/feedback";
import { AdminContentActions, ReportButton } from "@/components/moderation";
import { Button } from "@/components/ui/button";
import { apiFetch, isApiError } from "@/lib/api";

import { Comments } from "./comments";
import { GuestAction } from "./guest-action";
import { viewerKey, type BlogPost, type PostComment } from "./post-api";

interface LikeResult {
  liked: boolean;
  likesCount: number;
}

// A different viewer (logout, or another account logging in on the same tab) gets a fresh
// copy with empty state, so one user's like state and comments are never shown to another.
export function PostInteractions({ initial }: { initial: BlogPost }) {
  const { user, status } = useCurrentUser();
  return <ViewerInteractions key={viewerKey(status, user?.id)} initial={initial} />;
}

function ViewerInteractions({ initial }: { initial: BlogPost }) {
  const { user, status } = useCurrentUser();
  const router = useRouter();
  const toast = useToast();
  const loggedIn = status === "authenticated" && !!user;
  const [likesCount, setLikesCount] = useState(initial.likesCount);
  const [comments, setComments] = useState<PostComment[]>(initial.comments);
  // null = not known yet (a logged-in reader's likedByMe comes from the reload below)
  const [liked, setLiked] = useState<boolean | null>(null);
  const [liking, setLiking] = useState(false);

  useEffect(() => {
    if (!loggedIn) return;
    let active = true;
    apiFetch<BlogPost>(`/posts/${encodeURIComponent(initial.id)}`, { authRedirect: false }).then(
      (post) => {
        if (!active) return;
        setLiked(post.likedByMe === true);
        setLikesCount(post.likesCount);
        setComments(post.comments);
      },
      () => active && setLiked(false), // keep the static data; pressing Like still works (409 = already liked)
    );
    return () => {
      active = false;
    };
  }, [loggedIn, initial.id]);

  async function toggleLike() {
    if (liked === null) return;
    setLiking(true);
    const path = `/posts/${encodeURIComponent(initial.id)}/like`;
    try {
      const result = await apiFetch<LikeResult>(path, { method: liked ? "DELETE" : "POST" });
      setLiked(result.liked);
      setLikesCount(result.likesCount);
    } catch (error) {
      if (isApiError(error) && error.status === 409) setLiked(true); // BLG-06: liked once already
      else if (isApiError(error) && error.status === 404 && liked) setLiked(false); // like already removed
      else toast.error(error);
    } finally {
      setLiking(false);
    }
  }

  const likeLabel = `${likesCount} ${likesCount === 1 ? "like" : "likes"}`;

  return (
    <div className="flex flex-col gap-8">
      <div className="flex flex-wrap items-center gap-3">
        <p className="inline-flex items-center gap-2 font-heading" aria-live="polite">
          <Heart aria-hidden="true" className="size-5" /> {likeLabel}
        </p>
        {loggedIn ? (
          <Button
            type="button"
            variant={liked ? "default" : "neutral"}
            size="sm"
            aria-pressed={liked === true}
            disabled={liked === null || liking}
            onClick={() => void toggleLike()}
          >
            {liking || liked === null ? <Spinner /> : <Heart aria-hidden="true" />}
            {liked ? "Unlike" : "Like"}
          </Button>
        ) : status === "loading" ? null : (
          <GuestAction label="Like" icon={<Heart aria-hidden="true" />} />
        )}
        {loggedIn ? (
          <>
            <ReportButton contentType="post" contentId={initial.id} />
            {/* GEN-10: admins only; hiding shows a "Hidden" badge, deleting goes back to the blog */}
            <AdminContentActions contentType="post" contentId={initial.id} onDeleted={() => router.push("/blog")} />
          </>
        ) : status === "loading" ? null : (
          <GuestAction label="Report" icon={<Flag aria-hidden="true" />} />
        )}
      </div>

      <Comments postId={initial.id} comments={comments} onChange={setComments} />
    </div>
  );
}
