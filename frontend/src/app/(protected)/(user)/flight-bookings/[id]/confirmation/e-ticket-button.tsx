"use client";

// FLT-23: "Download e-ticket (PDF)". GET /api/flight-bookings/:id/e-ticket through apiFetch
// (same-origin, the httpOnly cookie is sent by the browser and never read here), saved under
// the backend's file name. One download at a time; a failure shows the message and the
// button can be used again.

import { Download } from "lucide-react";
import { useRef, useState } from "react";

import { ErrorState, Spinner } from "@/components/feedback";
import { Button } from "@/components/ui/button";
import { apiFetch } from "@/lib/api";

import { eTicketFileName } from "./confirmation-data";

function saveFile(file: Blob, fileName: string) {
  const url = URL.createObjectURL(file);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

export function ETicketButton({ bookingId, bookingReference }: { bookingId: string; bookingReference: string }) {
  const [downloading, setDownloading] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const inFlight = useRef(false);

  async function download() {
    if (inFlight.current) return;
    inFlight.current = true;
    setDownloading(true);
    setError(null);
    try {
      const pdf = await apiFetch<Blob>(`/flight-bookings/${encodeURIComponent(bookingId)}/e-ticket`, {
        responseType: "blob",
        headers: { Accept: "application/pdf" },
      });
      saveFile(pdf, eTicketFileName(bookingReference));
    } catch (caught) {
      setError(caught);
    } finally {
      inFlight.current = false;
      setDownloading(false);
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-3">
        <Button onClick={download} disabled={downloading}>
          {downloading ? <Spinner /> : <Download aria-hidden="true" />}
          Download e-ticket (PDF)
        </Button>
        <span role="status" className="text-sm">
          {downloading ? "Preparing your e-ticket…" : ""}
        </span>
      </div>
      {error !== null && (
        <ErrorState title="We couldn't download your e-ticket" error={error} hideBack />
      )}
    </div>
  );
}
