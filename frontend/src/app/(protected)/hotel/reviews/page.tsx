import { MessageSquare, Star } from "lucide-react";
import type { Metadata } from "next";

import { SessionRecovery } from "@/components/auth";
import { EmptyState, ErrorState } from "@/components/feedback";
import { Pagination, parsePageParam } from "@/components/pagination";
import { isApiError, isUnauthorized } from "@/lib/api";
import { serverFetch } from "@/lib/api/server";
import type { CurrentUser } from "@/lib/auth/types";

import { PostedReply, ReplyForm } from "./reply-form";
import { formatReviewDate, type HotelReviewsPage } from "./review-types";

// HTL-16 (HTL-26, bonus): /hotel/reviews, hotel moderators only (the hotel layout's
// RouteGuard; the backend checks the review's hotel on reply). PDF §9 moderator dashboards:
// Dynamic SSR + client reply form. Hotel id: /auth/me providerId (BE-2). Reviews:
// GET /api/hotels/:id/reviews?page= (newest first, 10 per page, GEN-05; hidden reviews are
// not listed). ApiError is never re-thrown (frontend/README.md).
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Reviews",
};

type SearchParams = Record<string, string | string[] | undefined>;

export default async function HotelReviewsPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const page = parsePageParam((await searchParams).page);

  let hotelId: string | null;
  let data: HotelReviewsPage | null = null;
  try {
    const me = await serverFetch<CurrentUser>("/auth/me");
    hotelId = me.providerType === "hotel" ? (me.providerId ?? null) : null;
    if (hotelId) {
      data = await serverFetch<HotelReviewsPage>(`/hotels/${encodeURIComponent(hotelId)}/reviews?page=${page}`);
    }
  } catch (error) {
    if (isUnauthorized(error)) return <SessionRecovery />;
    return (
      <Shell>
        <ErrorState
          title="We couldn't load your reviews"
          message={isApiError(error) ? error.message : "Something went wrong. Please try again."}
          backHref={page > 1 ? `/hotel/reviews?page=${page}` : "/hotel/reviews"}
          backLabel="Try again"
        />
      </Shell>
    );
  }

  if (!hotelId || !data) {
    return (
      <Shell>
        <ErrorState
          title="No hotel is linked to your account"
          message="Ask an admin to link your moderator account to a hotel, then try again."
          backHref="/hotel"
        />
      </Shell>
    );
  }

  return (
    <Shell>
      <p className="flex flex-wrap items-center gap-2">
        <Star aria-hidden="true" className="size-5" />
        {data.ratingsCount > 0 ? (
          <span>
            <span className="font-heading">{data.averageRating.toFixed(2)} / 5</span> average from{" "}
            {data.ratingsCount === 1 ? "1 rating" : `${data.ratingsCount} ratings`}
          </span>
        ) : (
          <span>No ratings yet</span>
        )}
      </p>

      {data.items.length === 0 ? (
        <EmptyState
          icon={MessageSquare}
          title="No reviews yet"
          message={
            data.total > 0
              ? "There are no reviews on this page."
              : "Guests can review your hotel after their stay. Their reviews will appear here."
          }
        />
      ) : (
        <ul className="flex flex-col gap-4" aria-label="Reviews">
          {data.items.map((review) => (
            <li
              key={review.id}
              className="flex flex-col gap-3 rounded-base border-2 border-border bg-secondary-background p-4 shadow-shadow"
            >
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h2 className="font-heading text-base">{review.reviewer.name}</h2>
                <span className="text-sm">{formatReviewDate(review.createdAt)}</span>
              </div>
              <p className="flex items-center gap-1 text-sm" aria-label={`Rated ${review.rating} out of 5`}>
                {Array.from({ length: 5 }, (_, i) => (
                  <Star key={i} aria-hidden="true" className={i < review.rating ? "size-4 fill-current" : "size-4"} />
                ))}
                <span className="ml-1 font-heading">{review.rating} / 5</span>
              </p>
              {review.comment ? (
                <p className="whitespace-pre-line">{review.comment}</p>
              ) : (
                <p className="text-sm">The guest left a rating without a comment.</p>
              )}
              {review.reply ? (
                <PostedReply reply={review.reply} />
              ) : (
                <ReplyForm reviewId={review.id} reviewerName={review.reviewer.name} />
              )}
            </li>
          ))}
        </ul>
      )}

      <Pagination
        page={data.page}
        totalPages={data.totalPages}
        label="Review pages"
        getPageHref={(p) => (p > 1 ? `/hotel/reviews?page=${p}` : "/hotel/reviews")}
      />
    </Shell>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-4 py-10">
      <header className="flex flex-col gap-1">
        <h1 className="text-3xl sm:text-4xl">Reviews</h1>
        <p>Read what guests say about your hotel and reply to them. Each review can have one reply.</p>
      </header>
      {children}
    </main>
  );
}
