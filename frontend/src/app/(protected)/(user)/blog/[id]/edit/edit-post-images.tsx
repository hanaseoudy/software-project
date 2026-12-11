"use client";

// BLG-10 / GEN-08: the post's images on the edit page. The post already exists, so a chosen image is
// uploaded at once (shared ImageUpload: JPG or PNG, up to 5 MB, at most 5 per post) and listed with the id
// from the upload response. Every image, the ones the post already had (ids from GET /api/posts/:id,
// "imageItems", sent only to the author) and the ones added here, can be removed after a confirmation (GEN-03).

import { useState } from "react";

import { uploadPostImage, type PostImage } from "@/components/blog";
import { ConfirmDialog } from "@/components/dialogs";
import { ImageUpload } from "@/components/shared/image-upload";
import { Button } from "@/components/ui/button";
import { IMAGE_LIMITS } from "@/lib/image-validation";

import { removePostImage, uploadErrorFor } from "./edit-post-api";

interface Props {
  postId: string;
  /** The post's images with their ids ("imageItems" from GET /api/posts/:id). */
  initialImages: PostImage[];
}

const imageClass = "aspect-video w-full rounded-base border-2 border-border object-cover";

export function EditPostImages({ postId, initialImages }: Props) {
  const [images, setImages] = useState<PostImage[]>(initialImages);
  const [note, setNote] = useState("");

  async function upload(file: File) {
    try {
      const image = await uploadPostImage(postId, file);
      setImages((list) => [...list, { id: image.id, url: image.url }]);
      setNote(`Image ${file.name} added to the post.`);
    } catch (error) {
      throw uploadErrorFor(error);
    }
  }

  async function remove(image: PostImage) {
    const { images: remaining } = await removePostImage(postId, image.id);
    // The response lists the post's remaining images, so the screen shows exactly what the post has.
    setImages(remaining);
    setNote("Image removed from the post.");
  }

  return (
    <section aria-labelledby="post-images-heading" className="flex flex-col gap-3">
      <h2 id="post-images-heading" className="text-2xl">
        Images
      </h2>
      <p className="text-sm">
        New images are added to the post as soon as they are uploaded. You can remove any image of the post here.
      </p>
      {images.length > 0 && (
        <ul aria-label="Images of this post" className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {images.map((image, index) => {
            const label = `Image ${index + 1} of the post`;
            return (
              <li key={image.id} className="flex flex-col gap-2">
                {/* Uploaded photos come from /api/uploads (proxied); next/image would need remote config. */}
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={image.url} alt={label} className={imageClass} />
                <ConfirmDialog
                  trigger={
                    <Button variant="neutral" size="sm" aria-label={`Remove ${label.toLowerCase()}`}>
                      Remove
                    </Button>
                  }
                  title="Remove this image?"
                  description="The image will be removed from the post and its file deleted."
                  confirmLabel="Remove image"
                  pendingLabel="Removing…"
                  onConfirm={() => remove(image)}
                />
              </li>
            );
          })}
        </ul>
      )}
      <ImageUpload maxFiles={IMAGE_LIMITS.post} currentCount={images.length} upload={upload} />
      <p aria-live="polite" className="text-sm">
        {note}
      </p>
    </section>
  );
}
