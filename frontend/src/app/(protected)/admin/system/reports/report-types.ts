// GEN-10: types and helpers for the admin reports page (/admin/system/reports).
//   GET /api/admin/reports?page=   open reports, oldest first, 10 per page (GEN-05)
//   PATCH /api/admin/reports/:id   { action: "dismiss" | "hide" | "delete" }

import type { ContentType } from "@/components/moderation";
import type { Paginated } from "@/lib/api";

export type ReportAction = "dismiss" | "hide" | "delete";

export interface ReportItem {
  id: string;
  contentType: ContentType;
  contentId: string;
  reason: string;
  status: "open" | "dismissed" | "resolved";
  createdAt: string;
  reporter: { id: string; name: string };
  /** Post or itinerary title, or the start of a comment or review; null when the content was deleted. */
  contentPreview: string | null;
  /** The post of a comment, the hotel of a review; null otherwise. */
  parentId: string | null;
}

export type ReportsPage = Paginated<ReportItem>;

export interface ResolveReportResult {
  id: string;
  action: ReportAction;
  status: "dismissed" | "resolved";
  contentType: ContentType;
  contentId: string;
  otherReportsResolved: number;
}

const BASE = "/admin/system/reports";

export function reportsHref(page: number): string {
  return page > 1 ? `${BASE}?page=${page}` : BASE;
}

export function reportsApiPath(page: number): string {
  return `/admin/reports?page=${page}`;
}

export const TYPE_LABEL: Record<ContentType, string> = {
  post: "Post",
  comment: "Comment",
  review: "Review",
  itinerary: "Itinerary",
};

/** Where the admin can see the reported content, or null when there is no page to open. */
export function contentLink(report: ReportItem): { href: string; label: string } | null {
  if (report.contentPreview === null) return null;
  const id = encodeURIComponent(report.contentId);
  switch (report.contentType) {
    case "post":
      return { href: `/blog/${id}`, label: "Open the post" };
    case "itinerary":
      return { href: `/explore/${id}`, label: "Open the itinerary" };
    case "comment":
      return report.parentId ? { href: `/blog/${encodeURIComponent(report.parentId)}`, label: "Open the post" } : null;
    case "review":
      return report.parentId ? { href: `/hotels/${encodeURIComponent(report.parentId)}`, label: "Open the hotel" } : null;
    default:
      return null;
  }
}

/** "5 Dec 2026, 12:22 UTC": the same time for every admin, wherever they are. */
export function formatReportedOn(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  const day = date.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
  const time = date.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "UTC" });
  return `${day}, ${time} UTC`;
}
