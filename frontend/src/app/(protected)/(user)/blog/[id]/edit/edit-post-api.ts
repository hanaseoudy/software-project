// BLG-04 / BLG-08 / BLG-10: the edit page's backend calls (apiFetch sends the login cookie). Adding an image
// uses the shared uploadPostImage (POST /api/posts/:id/images).
//   PATCH  /api/posts/:id                    { title?, content?, tags?, status? }: omitted fields are unchanged
//   DELETE /api/posts/:id                    204: the post, its comments and likes are deleted
//   DELETE /api/posts/:id/images/:imageId    200 { message, images }: the post's remaining images

import type { PostFormValues, PostImage, PostStatus, SavedPost } from "@/components/blog";
import { ApiError, apiFetch, isApiError } from "@/lib/api";

/** The body of PATCH /api/posts/:id. */
export type PostChanges = Partial<PostFormValues> & { status?: PostStatus };

interface PostState {
  values: PostFormValues;
  status: PostStatus;
}

/** Only what differs from the post as it was loaded: the backend leaves omitted fields unchanged. */
export function postChanges(before: PostState, values: PostFormValues, status: PostStatus): PostChanges {
  const changes: PostChanges = {};
  if (values.title !== before.values.title) changes.title = values.title;
  if (values.content !== before.values.content) changes.content = values.content;
  if (values.tags.join("\n") !== before.values.tags.join("\n")) changes.tags = values.tags;
  if (status !== before.status) changes.status = status;
  return changes;
}

const postPath = (id: string) => `/posts/${encodeURIComponent(id)}`;

export function updatePost(id: string, changes: PostChanges): Promise<SavedPost> {
  return apiFetch<SavedPost>(postPath(id), { method: "PATCH", json: changes });
}

export async function deletePost(id: string): Promise<void> {
  await apiFetch(postPath(id), { method: "DELETE" });
}

export function removePostImage(id: string, imageId: string): Promise<{ message: string; images: PostImage[] }> {
  return apiFetch(`${postPath(id)}/images/${encodeURIComponent(imageId)}`, { method: "DELETE" });
}

/**
 * GEN-08: a clear reason for a rejected upload, chosen by status code. 413 is a file over 5 MB and 415 a
 * type the server does not accept; a 400 (no file, not a valid JPG or PNG, already 5 images) and any other
 * error keep the backend's own message.
 */
export function uploadErrorFor(error: unknown): unknown {
  if (!isApiError(error)) return error;
  if (error.status === 413) return new ApiError(413, "The image is larger than 5 MB. Choose a smaller JPG or PNG.");
  if (error.status === 415) return new ApiError(415, "Only JPG and PNG images can be uploaded.");
  return error;
}
