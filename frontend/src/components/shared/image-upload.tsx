// frontend/src/components/shared/ImageUpload.tsx
"use client";

import { useRef, useState, type ChangeEvent } from "react";
import { Button } from "@/components/ui/button"; // assumed: your shadcn button from FND-1
import { validateImageFiles } from "@/lib/image-validation";
import { ApiError } from "@/lib/api/index";

type Props = {
  maxFiles: number; // use IMAGE_LIMITS.post, etc.
  currentCount: number; // images already attached
  upload: (file: File) => Promise<void>; // the page supplies the real API call
  onDone?: () => void; // page refreshes its image list here
  disabled?: boolean;
};

/**
 * Usage (the page supplies the upload call):
 *   <ImageUpload
 *     maxFiles={IMAGE_LIMITS.post}
 *     currentCount={images.length}
 *     upload={(file) => uploadPostImage(file)}
 *     onDone={refreshImages}
 *   />
 */
export function ImageUpload({
  maxFiles,
  currentCount,
  upload,
  onDone,
  disabled,
}: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [errors, setErrors] = useState<string[]>([]);
  const [uploading, setUploading] = useState(false);
  const remaining = maxFiles - currentCount;

  async function handleChange(e: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? []);
    e.target.value = ""; // lets the user pick the same file again
    if (files.length === 0) return;

    const { valid, errors: checkErrors } = validateImageFiles(
      files,
      currentCount,
      maxFiles,
    );
    const backendErrors: string[] = [];
    let uploaded = 0;

    setUploading(true);
    for (const file of valid) {
      try {
        await upload(file);
        uploaded++;
      } catch (err) {
        const reason =
          err instanceof ApiError
            ? err.message
            : "Upload failed. Please try again.";
        backendErrors.push(`${file.name}: ${reason}`);
      }
    }
    setUploading(false);
    setErrors([...checkErrors, ...backendErrors]);
    if (uploaded > 0) onDone?.();
  }

  return (
    <div className="flex flex-col items-start gap-3">
      {" "}
      <input
        ref={inputRef}
        type="file"
        accept="image/jpeg,image/png"
        multiple={remaining > 1}
        onChange={handleChange}
        className="hidden"
      />
      <Button
        type="button"
        onClick={() => inputRef.current?.click()}
        disabled={disabled || uploading || remaining <= 0}
      >
        {uploading ? "Uploading…" : "Add images"}
      </Button>
      <p className="text-sm">
        {currentCount} / {maxFiles} images (JPG or PNG, max 5 MB each)
      </p>
      {errors.length > 0 && (
        <ul role="alert" className="text-sm font-medium text-burgundy">
          {errors.map((msg) => (
            <li key={msg}>{msg}</li>
          ))}
        </ul>
      )}
    </div>
  );
}
