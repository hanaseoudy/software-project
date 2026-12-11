"use client";

// BLG-04 / BLG-08 / BLG-10: the editor of the logged-in author's own post. GET /api/posts/:id returns any
// published post to anyone, so the page only shows the editor when the post's author is the logged-in user
// (FND-2's current user); everyone else sees "Post not found". The backend still checks ownership on every
// change (403). Uses the shared post form (BLG-5) in edit mode:
//   - a draft: "Save draft" and "Publish" (PATCH status: "published");
//   - a published post: only "Save changes", so it is never turned back into a draft by mistake.
// After saving, the author goes to the post page; after deleting (GEN-03 confirmation), to their posts.
// BLG-13 (optional): a chosen itinerary is attached after saving (PATCH /api/posts/:id/itinerary).

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { useCurrentUser } from "@/components/auth";
import {
  attachItinerary,
  PostForm,
  PostItineraryField,
  uploadPostImage,
  type PostFormResult,
  type PostFormValues,
  type PostStatus,
} from "@/components/blog";
import { ConfirmDialog } from "@/components/dialogs";
import { LoadingState, useToast } from "@/components/feedback";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import type { BlogPost } from "@/app/(public)/blog/[id]/post-api";

import { MY_POSTS_HREF, postHref } from "../../mine/my-posts-data";
import { deletePost, postChanges, updatePost } from "./edit-post-api";
import { EditPostImages } from "./edit-post-images";

// BLG-13: GET /api/posts/:id does not say which itinerary is attached, so the current one cannot be shown.
const ITINERARY_NOTE = "The itinerary attached now is not shown here; choosing one replaces it.";

export function EditPost({ post }: { post: BlogPost }) {
  const { user, status } = useCurrentUser();
  if (status === "loading") return <LoadingState label="Loading your post…" />;
  if (status !== "authenticated" || !user || post.author.id !== user.id) return <PostNotFound />;
  return <PostEditor post={post} />;
}

function PostNotFound() {
  return (
    <div role="status" className="flex flex-col items-start gap-3 rounded-base border-2 border-border bg-secondary-background p-5 shadow-shadow">
      <h1 className="font-display text-2xl">Post not found</h1>
      <p className="text-sm">This post does not exist, was removed, or is not one of your posts.</p>
      <Link href={MY_POSTS_HREF} className={buttonVariants()}>
        Back to my posts
      </Link>
    </div>
  );
}

function PostEditor({ post }: { post: BlogPost }) {
  const router = useRouter();
  const toast = useToast();
  // BE-6: "status" is sent only for the author's own draft; without it the post is published.
  const initialStatus: PostStatus = post.status ?? "published";
  const isDraft = initialStatus === "draft";
  const initial: PostFormValues = { title: post.title, content: post.content, tags: post.tags };
  const [itineraryId, setItineraryId] = useState("");

  function save(values: PostFormValues, status: PostStatus) {
    return updatePost(post.id, postChanges({ values: initial, status: initialStatus }, values, status));
  }

  function done({ status, itineraryNotAttached }: PostFormResult) {
    const saved = status !== initialStatus ? "Post published" : isDraft ? "Draft saved" : "Changes saved";
    toast.success(itineraryNotAttached ? `${saved} without the itinerary` : saved);
    router.push(postHref(post.id));
  }

  async function remove() {
    await deletePost(post.id);
    toast.success("Post deleted");
    router.push(MY_POSTS_HREF);
  }

  return (
    <>
      <header className="flex flex-col gap-2">
        <h1 className="text-3xl [overflow-wrap:anywhere] sm:text-4xl">Edit post</h1>
        <p>Change the title, body and tags, add or remove images{isDraft ? ", or publish your draft" : ""}.</p>
      </header>
      <Card>
        <CardContent>
          <PostForm
            mode="edit"
            initialValues={initial}
            initialStatus={initialStatus}
            statuses={isDraft ? ["draft", "published"] : ["published"]}
            labels={isDraft ? { draft: "Save draft", publish: "Publish" } : { publish: "Save changes" }}
            hideImages
            onSave={save}
            uploadImage={uploadPostImage}
            onDone={done}
            cancelHref={postHref(post.id)}
            itinerarySection={(state) => (
              <PostItineraryField value={itineraryId} onChange={setItineraryId} note={ITINERARY_NOTE} {...state} />
            )}
            attachItinerary={itineraryId ? (postId) => attachItinerary(postId, itineraryId) : undefined}
          />
        </CardContent>
      </Card>
      <EditPostImages postId={post.id} initialImages={post.imageItems ?? []} />
      <section aria-labelledby="delete-post-heading" className="flex flex-col items-start gap-3 rounded-base border-2 border-border bg-background p-5">
        <h2 id="delete-post-heading" className="text-2xl">
          Delete this post
        </h2>
        <p className="text-sm">The post is deleted with its comments and likes. This cannot be undone.</p>
        <ConfirmDialog
          trigger={<Button>Delete post</Button>}
          title="Delete this post?"
          description={`"${post.title}" will be deleted with its comments and likes. This cannot be undone.`}
          confirmLabel="Yes, delete post"
          dismissLabel="Keep post"
          pendingLabel="Deleting…"
          onConfirm={remove}
        />
      </section>
    </>
  );
}
