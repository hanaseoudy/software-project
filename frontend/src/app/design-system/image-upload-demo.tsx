"use client";

import { useState } from "react";

import { ImageUpload } from "@/components/shared/image-upload";
import { Button } from "@/components/ui/button";
import { IMAGE_LIMITS } from "@/lib/image-validation";
import { ApiError } from "@/lib/api";

export function ImageUploadDemo() {
  const [count, setCount] = useState(0);

  // Fake upload: waits half a second, then "succeeds".
  // A file with "fail" in its name pretends the backend rejected it.
  async function fakeUpload(file: File) {
    await new Promise((resolve) => setTimeout(resolve, 500));
    if (file.name.toLowerCase().includes("fail")) {
      throw new ApiError(400, "The server rejected this image (demo).");
    }
    setCount((c) => c + 1);
  }

  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm">
        Demo with a fake upload. Try a GIF, a file over 5 MB, a file with &quot;fail&quot; in its name, or more than{" "}
        {IMAGE_LIMITS.post} images.
      </p>
      <ImageUpload maxFiles={IMAGE_LIMITS.post} currentCount={count} upload={fakeUpload} />
      <Button variant="neutral" className="self-start" onClick={() => setCount(0)}>
        Reset count
      </Button>
    </div>
  );
}