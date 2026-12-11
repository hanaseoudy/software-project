"use client";

// BLG-01: create mode of the shared post form. POST /api/posts, then each chosen image to
// POST /api/posts/:id/images. Afterwards the author goes to their posts, drafts included (/blog/mine).
// BLG-13 (optional): a chosen itinerary is attached to the new post last (PATCH /api/posts/:id/itinerary).

import { useRouter } from "next/navigation";
import { useState } from "react";

import {
  attachItinerary,
  createPost,
  PostForm,
  PostItineraryField,
  uploadPostImage,
  type PostFormResult,
} from "@/components/blog";
import { useToast } from "@/components/feedback";

export const MY_POSTS_PATH = "/blog/mine";

export function NewPostForm() {
  const router = useRouter();
  const toast = useToast();
  const [itineraryId, setItineraryId] = useState("");

  function done({ status, failedImages, itineraryNotAttached }: PostFormResult) {
    const saved = status === "published" ? "Post published" : "Draft saved";
    const skipped = failedImages.length;
    const without = [
      ...(skipped > 0 ? [`${skipped} ${skipped === 1 ? "image" : "images"}`] : []),
      ...(itineraryNotAttached ? ["the itinerary"] : []),
    ];
    toast.success(without.length > 0 ? `${saved} without ${without.join(" and ")}` : saved);
    router.push(MY_POSTS_PATH);
  }

  return (
    <PostForm
      mode="create"
      onSave={createPost}
      uploadImage={uploadPostImage}
      onDone={done}
      cancelHref={MY_POSTS_PATH}
      itinerarySection={(state) => <PostItineraryField value={itineraryId} onChange={setItineraryId} {...state} />}
      attachItinerary={itineraryId ? (postId) => attachItinerary(postId, itineraryId) : undefined}
    />
  );
}
