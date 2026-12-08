"use client";

// BLG-02: the first image of a post in the list, with a placeholder when there is none or it fails to
// load. Decorative (empty alt): the post's title sits right next to it.

import { ImageOff } from "lucide-react";
import { useEffect, useRef, useState } from "react";

export function PostImage({ src }: { src: string | undefined }) {
  const [failed, setFailed] = useState(false);
  const image = useRef<HTMLImageElement>(null);

  // An image that failed before hydration fired its error event before React listened for it.
  useEffect(() => {
    const element = image.current;
    if (element?.complete && element.naturalWidth === 0) setFailed(true);
  }, []);

  if (!src || failed) {
    return (
      <span className="flex h-full w-full items-center justify-center gap-2 text-sm">
        <ImageOff aria-hidden="true" className="size-6" />
        No photo
      </span>
    );
  }
  return (
    // Uploaded photos come from /api/uploads (proxied); next/image would need remote config.
    // eslint-disable-next-line @next/next/no-img-element
    <img ref={image} src={src} alt="" className="h-full w-full object-cover" onError={() => setFailed(true)} />
  );
}
