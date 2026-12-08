"use client";

// BLG-10 / GEN-08: the post's images on the edit page. The post already exists, so a chosen image is
// uploaded at once (shared ImageUpload: JPG or PNG, up to 5 MB, at most 5 per post) and listed with the id
// from the upload response. An image added here can be removed after a confirmation (GEN-03). Images that
// were on the post before are shown without a remove control: GET /api/posts/:id gives their URLs but not
// the ids that removing them needs (open backend follow-up).

import { useState } from "react";

import { uploadPostImage, type PostImage } from "@/components/blog";
import { ConfirmDialog } from "@/components/dialogs";
import { ImageUpload } from "@/components/shared/image-upload";
import { Button } from "@/components/ui/button";
import { IMAGE_LIMITS } from "@/lib/image-validation";

import { removePostImage, uploadErrorFor } from "./edit-post-api";

interface Props {
  postId: string;
  /** The image URLs from GET /api/posts/:id. */
  imageUrls: string[];
}

const imageClass = "aspect-video w-full rounded-base border-2 border-border object-cover";

export function EditPostImages({ postId, imageUrls }: Props) {
  const [earlier, setEarlier] = useState<string[]>(imageUrls);
  const [added, setAdded] = useState<PostImage[]>([]);
  const [note, setNote] = useState("");
  const count = earlier.length + added.length;

  async function upload(file: File) {
    try {
      const image = await uploadPostImage(postId, file);
      setAdded((list) => [...list, { id: image.id, url: image.url }]);
      setNote(`Image ${file.name} added to the post.`);
    } catch (error) {
      throw uploadErrorFor(error);
    }
  }

  async function remove(image: PostImage) {
    const { images } = await removePostImage(postId, image.id);
    // The response lists the post's remaining images, so the screen shows exactly what the post has.
    const addedIds = new Set(added.map((item) => item.id));
    setAdded(images.filter((item) => addedIds.has(item.id)));
    setEarlier(images.filter((item) => !addedIds.has(item.id)).map((item) => item.url));
    setNote("Image removed from the post.");
  }

  return (
    <section aria-labelledby="post-images-heading" className="flex flex-col gap-3">
      <h2 id="post-images-heading" className="text-2xl">
        Images
      </h2>
      <p className="text-sm">
        New images are added to the post as soon as they are uploaded, and you can remove them here. Images the post
        already had cannot be removed on this page yet.
      </p>
      {count > 0 && (
        <ul aria-label="Images of this post" className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {earlier.map((url, index) => (
            <li key={url}>
              {/* Uploaded photos come from /api/uploads (proxied); next/image would need remote config. */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={url} alt={`Image ${index + 1} of the post`} className={imageClass} />
            </li>
          ))}
          {added.map((image, index) => {
            const label = `Image ${earlier.length + index + 1} of the post`;
            return (
              <li key={image.id} className="flex flex-col gap-2">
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
      <ImageUpload maxFiles={IMAGE_LIMITS.post} currentCount={count} upload={upload} />
      <p aria-live="polite" className="text-sm">
        {note}
      </p>
    </section>
  );
}
