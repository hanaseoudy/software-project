// BLG-01 / BLG-10: the post editor's backend calls (registered users; cookies are sent by apiFetch).
//   POST /api/posts               { title, content, status, tags } -> 201 PostResponseDto (with id)
//   POST /api/posts/:id/images    multipart field "image", one JPG or PNG up to 5 MB per call (GEN-08)
//                                 -> 201 AttachedImageResponseDto { id, url, postId }

import { apiFetch } from "@/lib/api";

import type { PostFormValues, PostImage, PostStatus } from "./post-rules";

/** The part of PostResponseDto the editor uses. */
export interface SavedPost {
  id: string;
  status: PostStatus;
  images: PostImage[];
}

export function createPost(values: PostFormValues, status: PostStatus): Promise<SavedPost> {
  return apiFetch<SavedPost>("/posts", {
    method: "POST",
    json: { title: values.title, content: values.content, status, tags: values.tags },
  });
}

/** AttachedImageResponseDto: the image just attached; its id is what removing it needs (BLG-10). */
export interface AttachedImage extends PostImage {
  postId: string;
}

export function uploadPostImage(postId: string, file: File): Promise<AttachedImage> {
  const body = new FormData();
  body.append("image", file);
  return apiFetch<AttachedImage>(`/posts/${encodeURIComponent(postId)}/images`, { method: "POST", body });
}
