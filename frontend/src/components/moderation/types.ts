// FND-11 (GEN-09, GEN-10): the content kinds that can be reported, hidden or deleted.
// Same values as the backend's ReportContentType (POST /api/reports, /api/admin/content/:type/:id).
export type ContentType = "post" | "comment" | "review" | "itinerary";

/** GEN-09: the backend trims the reason and accepts 1 to 500 characters. */
export const REPORT_REASON_MAX_LENGTH = 500;

/** How each kind is named in labels, e.g. "Report this review". */
export const CONTENT_LABEL: Record<ContentType, string> = {
  post: "post",
  comment: "comment",
  review: "review",
  itinerary: "itinerary",
};

export function contentPath(contentType: ContentType, contentId: string) {
  return `/admin/content/${encodeURIComponent(contentType)}/${encodeURIComponent(contentId)}`;
}
