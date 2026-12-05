// HTL-16 (HTL-26, bonus): the shapes of GET /api/hotels/:id/reviews (HotelReviewsPageDto)
// and the reply rule of POST /api/reviews/:id/reply (ReplyToReviewDto: 1 to 1000 characters,
// trimmed). A review has at most one reply, and there is no endpoint to edit it.

export interface ReviewReply {
  text: string;
  repliedAt: string;
}

export interface HotelReview {
  id: string;
  reviewer: { id: string | null; name: string };
  rating: number;
  comment: string | null;
  createdAt: string;
  updatedAt: string;
  reply: ReviewReply | null;
}

export interface HotelReviewsPage {
  hotelId: string;
  averageRating: number;
  ratingsCount: number;
  items: HotelReview[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

export const REPLY_MAX_LENGTH = 1000;

export function validateReply(text: string): string | null {
  const trimmed = text.trim();
  if (trimmed === "") return "Write a reply first.";
  if (trimmed.length > REPLY_MAX_LENGTH) return `Use at most ${REPLY_MAX_LENGTH} characters.`;
  return null;
}

/** "18 Nov 2026": the day only, the same for every visitor (stored times are UTC). */
export function formatReviewDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
}
