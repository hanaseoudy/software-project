"use client";

// BLG-01: create mode of the shared post form. POST /api/posts, then each chosen image to
// POST /api/posts/:id/images. Afterwards the author goes to their posts, drafts included (/blog/mine).

import { useRouter } from "next/navigation";

import { createPost, PostForm, uploadPostImage, type PostFormResult } from "@/components/blog";
import { useToast } from "@/components/feedback";

export const MY_POSTS_PATH = "/blog/mine";

export function NewPostForm() {
  const router = useRouter();
  const toast = useToast();

  function done({ status, failedImages }: PostFormResult) {
    const saved = status === "published" ? "Post published" : "Draft saved";
    const skipped = failedImages.length;
    toast.success(skipped > 0 ? `${saved} without ${skipped} ${skipped === 1 ? "image" : "images"}` : saved);
    router.push(MY_POSTS_PATH);
  }

  return (
    <PostForm mode="create" onSave={createPost} uploadImage={uploadPostImage} onDone={done} cancelHref={MY_POSTS_PATH} />
  );
}
