import { Clock, MapPin, MessageSquare, Star } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { EmptyState, ErrorState } from "@/components/feedback";
import { SaveButton } from "@/components/favourites";
import { Pagination, parsePageParam } from "@/components/pagination";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { isApiError, type FieldErrors } from "@/lib/api";
import { serverFetch } from "@/lib/api/server";
import { cn } from "@/lib/utils";

import {
  availableRoomsPath,
  describeTiers,
  detailsHref,
  formatReviewDate,
  reviewsPath,
  roomsFromParams,
  stayFromParams,
  validateStay,
  type AvailableRoomsPage,
  type HotelDetails,
  type HotelReviewsPage,
} from "./hotel-types";
import { ReviewActions } from "./review-actions";
import { RoomPicker } from "./room-picker";
import { StayForm } from "./stay-form";

// HTL-2 (HTL-02, HTL-15, HTL-24): /hotels/[id], public (guests and registered users).
// PDF §9: Dynamic SSR, because the free rooms depend on the dates in the URL.
//   GET /api/hotels/:id                   profile, photos, amenities, times, policy, rating
//   GET /api/hotels/:id/rooms/available   free rooms for ?checkIn&checkOut (10 per page)
//   GET /api/hotels/:id/reviews?page=     reviews, newest first (10 per page)
// Rooms and reviews each have their own page number (roomsPage, reviewsPage). Errors are
// caught here and never re-thrown (frontend/README.md); the rooms and the reviews fail on
// their own without hiding the rest of the page.
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Hotel",
};

type SearchParams = Record<string, string | string[] | undefined>;

export default async function HotelDetailsPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<SearchParams>;
}) {
  const { id } = await params;
  const query = await searchParams;
  const stay = stayFromParams(query);
  const selected = roomsFromParams(query);
  const roomsPage = parsePageParam(query.roomsPage);
  const reviewsPage = parsePageParam(query.reviewsPage);

  let hotel: HotelDetails;
  try {
    hotel = await serverFetch<HotelDetails>(`/hotels/${encodeURIComponent(id)}`);
  } catch (error) {
    const notFound = isApiError(error) && (error.status === 404 || error.status === 400);
    return (
      <Shell>
        <ErrorState
          title={notFound ? "Hotel not found" : "We couldn't load this hotel"}
          message={
            notFound
              ? "This hotel doesn't exist or isn't available."
              : isApiError(error)
                ? error.message
                : "Something went wrong. Please try again."
          }
          backHref={notFound ? "/hotels" : detailsHref(id, { stay, selected, roomsPage, reviewsPage })}
          backLabel={notFound ? "Back to hotel search" : "Try again"}
        />
      </Shell>
    );
  }

  const hasDates = stay.checkIn !== "" || stay.checkOut !== "";
  let stayErrors: FieldErrors = hasDates ? validateStay(stay) : {};
  let rooms: AvailableRoomsPage | null = null;
  let roomsError: string | null = null;
  if (hasDates && Object.keys(stayErrors).length === 0) {
    try {
      rooms = await serverFetch<AvailableRoomsPage>(availableRoomsPath(id, stay, roomsPage));
    } catch (error) {
      if (isApiError(error) && Object.keys(error.fieldErrors).length > 0) stayErrors = error.fieldErrors;
      else roomsError = isApiError(error) ? error.message : "Something went wrong. Please try again.";
    }
  }

  let reviews: HotelReviewsPage | null = null;
  let reviewsError: string | null = null;
  try {
    reviews = await serverFetch<HotelReviewsPage>(reviewsPath(id, reviewsPage));
  } catch (error) {
    reviewsError = isApiError(error) ? error.message : "Something went wrong. Please try again.";
  }

  const [mainImage, ...otherImages] = hotel.images;

  return (
    <Shell>
      <header className="flex flex-col gap-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <h1 className="text-3xl sm:text-4xl">{hotel.name}</h1>
          <SaveButton type="hotel" id={hotel.id} />
        </div>
        <p className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <span className="flex items-center gap-1" aria-label={`${hotel.starRating} star hotel`}>
            {Array.from({ length: hotel.starRating }, (_, i) => (
              <Star key={i} aria-hidden="true" className="size-4 fill-current" />
            ))}
          </span>
          <span className="flex items-center gap-1">
            <MapPin aria-hidden="true" className="size-4" />
            {hotel.address}, {hotel.cityName}, {hotel.countryName}
          </span>
        </p>
        <p className="flex items-center gap-2">
          <Star aria-hidden="true" className="size-5" />
          {hotel.reviewCount > 0 ? (
            <span>
              <span className="font-heading">{hotel.averageRating.toFixed(1)} / 5</span> from{" "}
              {hotel.reviewCount === 1 ? "1 rating" : `${hotel.reviewCount} ratings`}
            </span>
          ) : (
            <span>No ratings yet</span>
          )}
        </p>
      </header>

      {mainImage ? (
        <section aria-label="Photos" className="grid gap-2 sm:grid-cols-4">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={mainImage}
            alt={`Photo of ${hotel.name}`}
            className="aspect-video w-full rounded-base border-2 border-border object-cover sm:col-span-4 sm:aspect-[21/9]"
          />
          {otherImages.map((src, index) => (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              key={src}
              src={src}
              alt={`Photo ${index + 2} of ${hotel.name}`}
              className="aspect-video w-full rounded-base border-2 border-border object-cover"
            />
          ))}
        </section>
      ) : null}

      <section aria-labelledby="about-heading" className="flex flex-col gap-4">
        <h2 id="about-heading" className="text-2xl">
          About this hotel
        </h2>
        <p className="whitespace-pre-line">{hotel.description}</p>
        {hotel.amenities.length > 0 ? (
          <ul className="flex flex-wrap gap-2" aria-label="Amenities">
            {hotel.amenities.map((amenity) => (
              <li key={amenity}>
                <Badge variant="neutral">{amenity}</Badge>
              </li>
            ))}
          </ul>
        ) : null}
        <p className="flex flex-wrap items-center gap-x-6 gap-y-1">
          <span className="flex items-center gap-1">
            <Clock aria-hidden="true" className="size-4" />
            Check-in from <span className="font-heading">{hotel.checkInTime}</span>
          </span>
          <span className="flex items-center gap-1">
            <Clock aria-hidden="true" className="size-4" />
            Check-out by <span className="font-heading">{hotel.checkOutTime}</span>
          </span>
        </p>
        <div className="flex flex-col gap-1">
          <h3 className="font-heading">Cancellation policy</h3>
          {hotel.cancellationTiers.length > 0 ? (
            <ul className="list-disc pl-5" aria-label="Cancellation policy">
              {describeTiers(hotel.cancellationTiers).map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
          ) : (
            <p>This hotel hasn&apos;t set a cancellation policy.</p>
          )}
        </div>
      </section>

      <section aria-labelledby="rooms-heading" className="flex flex-col gap-4">
        <h2 id="rooms-heading" className="text-2xl">
          Rooms
        </h2>
        <p>Choose your dates to see the rooms that are free for your whole stay.</p>
        <StayForm hotelId={hotel.id} initialStay={stay} initialErrors={stayErrors} />
        {roomsError ? (
          <ErrorState
            title="We couldn't load the rooms"
            message={roomsError}
            backHref={detailsHref(id, { stay, selected, roomsPage, reviewsPage })}
            backLabel="Try again"
          />
        ) : rooms ? (
          rooms.items.length === 0 ? (
            <EmptyState
              title="No free rooms for these dates"
              message={
                rooms.total > 0
                  ? "There are no rooms on this page."
                  : "Every room is taken for at least one night of your stay. Try other dates."
              }
            />
          ) : (
            <RoomPicker
              key={`${stay.checkIn}|${stay.checkOut}|${rooms.page}`}
              hotelId={hotel.id}
              stay={stay}
              rooms={rooms}
              initialSelected={selected}
              reviewsPage={reviewsPage}
            />
          )
        ) : null}
      </section>

      <section aria-labelledby="reviews-heading" className="flex flex-col gap-4">
        <h2 id="reviews-heading" className="text-2xl">
          Reviews
        </h2>
        {reviewsError ? (
          <ErrorState
            title="We couldn't load the reviews"
            message={reviewsError}
            backHref={detailsHref(id, { stay, selected, roomsPage, reviewsPage })}
            backLabel="Try again"
          />
        ) : reviews && reviews.items.length === 0 ? (
          <EmptyState
            icon={MessageSquare}
            title="No reviews yet"
            message={
              reviews.total > 0
                ? "There are no reviews on this page."
                : "Guests can review this hotel after their stay."
            }
          />
        ) : reviews ? (
          <>
            <ul className="flex flex-col gap-4" aria-label="Reviews">
              {reviews.items.map((review) => (
                <li
                  key={review.id}
                  className="flex flex-col gap-3 rounded-base border-2 border-border bg-secondary-background p-4 shadow-shadow"
                >
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <h3 className="font-heading text-base">{review.reviewer.name}</h3>
                    <span className="text-sm">{formatReviewDate(review.createdAt)}</span>
                  </div>
                  <p className="flex items-center gap-1 text-sm" aria-label={`Rated ${review.rating} out of 5`}>
                    {Array.from({ length: 5 }, (_, i) => (
                      <Star key={i} aria-hidden="true" className={i < review.rating ? "size-4 fill-current" : "size-4"} />
                    ))}
                    <span className="ml-1 font-heading">{review.rating} / 5</span>
                  </p>
                  {review.comment ? <p className="whitespace-pre-line">{review.comment}</p> : null}
                  {review.reply ? (
                    <div className="flex flex-col gap-1 rounded-base border-2 border-border bg-background p-3">
                      <p className="font-heading text-sm">Reply from the hotel</p>
                      <p className="whitespace-pre-line text-sm">{review.reply.text}</p>
                      <p className="text-xs">{formatReviewDate(review.reply.repliedAt)}</p>
                    </div>
                  ) : null}
                  <ReviewActions reviewId={review.id} />
                </li>
              ))}
            </ul>
            <Pagination
              page={reviews.page}
              totalPages={reviews.totalPages}
              label="Review pages"
              getPageHref={(p) => detailsHref(id, { stay, selected, roomsPage, reviewsPage: p })}
            />
          </>
        ) : null}
      </section>

      <p>
        <Link href="/hotels" className={cn(buttonVariants({ variant: "secondary" }))}>
          Back to hotel search
        </Link>
      </p>
    </Shell>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return <main className="mx-auto flex w-full max-w-4xl flex-1 flex-col gap-8 px-4 py-10">{children}</main>;
}
