"use client";

// HTL-2 (GEN-09, GEN-10): the Report button (registered users) and the Hide / Delete actions
// (admins) of one review, from the shared moderation components. After an admin hides or
// deletes a review the page is refreshed, because hidden reviews are not listed.

import { useRouter } from "next/navigation";

import { AdminContentActions, ReportButton } from "@/components/moderation";

export function ReviewActions({ reviewId }: { reviewId: string }) {
  const router = useRouter();
  return (
    <div className="flex flex-wrap items-center gap-2">
      <ReportButton contentType="review" contentId={reviewId} />
      <AdminContentActions
        contentType="review"
        contentId={reviewId}
        onHidden={() => router.refresh()}
        onDeleted={() => router.refresh()}
      />
    </div>
  );
}
