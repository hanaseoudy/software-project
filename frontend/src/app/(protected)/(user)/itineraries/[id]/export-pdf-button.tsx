"use client";

import { Download } from "lucide-react";
import { useRef, useState } from "react";
import { useToast } from "@/components/feedback";
import { Button } from "@/components/ui/button";
import { apiFetch, isApiError, type ApiBlobResponse } from "@/lib/api";

export function fallbackPdfFilename(title: string): string {
  const safe = title.trim().replace(/[^a-z0-9]+/gi, "-").replace(/^-+|-+$/g, "").toLowerCase();
  return `${safe || "itinerary"}.pdf`;
}

export function filenameFromContentDisposition(value: string | null, fallback: string): string {
  if (!value) return fallback;
  const encoded = value.match(/filename\*\s*=\s*UTF-8''([^;]+)/i)?.[1];
  const plain = value.match(/filename\s*=\s*"([^"]+)"|filename\s*=\s*([^;]+)/i)?.[1] ?? value.match(/filename\s*=\s*([^;]+)/i)?.[1];
  const candidate = encoded ? decodeURIComponent(encoded) : plain;
  return candidate?.trim() || fallback;
}

export function ExportPdfButton({ itineraryId, title }: { itineraryId: string; title: string }) {
  const toast = useToast();
  const [pending, setPending] = useState(false);
  const inFlight = useRef(false);
  async function download() {
    if (inFlight.current) return;
    inFlight.current = true; setPending(true);
    let objectUrl: string | undefined;
    let anchor: HTMLAnchorElement | undefined;
    try {
      const result = await apiFetch<ApiBlobResponse>(`/itineraries/${encodeURIComponent(itineraryId)}/pdf`, { responseType: "blobWithHeaders" });
      if (!result.blob || (result.blob.type && result.blob.type !== "application/pdf")) throw new Error("The server returned an invalid PDF response.");
      objectUrl = URL.createObjectURL(result.blob);
      anchor = document.createElement("a");
      anchor.href = objectUrl;
      anchor.download = filenameFromContentDisposition(result.headers.get("content-disposition"), fallbackPdfFilename(title));
      anchor.style.display = "none";
      document.body.appendChild(anchor);
      anchor.click();
      toast.success("Your itinerary PDF is downloading.");
    } catch (error) {
      toast.error(isApiError(error) ? error.message : "We couldn't export this itinerary. Please try again.");
    } finally {
      if (anchor) anchor.remove();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
      inFlight.current = false; setPending(false);
    }
  }
  return <Button type="button" variant="secondary" disabled={pending} aria-busy={pending || undefined} onClick={() => void download()}>
    <Download aria-hidden="true" />{pending ? "Preparing PDF…" : "Export PDF"}
  </Button>;
}
