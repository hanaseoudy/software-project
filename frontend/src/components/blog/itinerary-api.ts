// BLG-13 (optional): attach one of my itineraries to my post.
//   GET   /api/itineraries?page=N        -> Paginated<MyItinerary>  (ITN-03: my own itineraries, 10 per page,
//                                           most recently updated first)
//   PATCH /api/posts/:id/itinerary        { itineraryId } -> { postId, itineraryId }  (author only; the
//                                           itinerary must exist and be mine; replaces any attached one)

import { apiFetch, isApiError, NETWORK_ERROR_STATUS, type Paginated } from "@/lib/api";

/** ITN-03: one item of GET /api/itineraries, exactly as the endpoint returns it. The ITN-03 list page should reuse this. */
export interface MyItinerary {
  id: string;
  title: string;
  countryIds: string[];
  /** A date without a time, "2027-02-10". */
  startDate: string;
  visibility: "PUBLIC" | "PRIVATE";
  dayCount: number;
}

/** PostItineraryResponseDto: only the ids, never the itinerary's content. */
export interface PostItinerary {
  postId: string;
  itineraryId: string | null;
}

/** One page of the logged-in user's own itineraries (GEN-05: fixed page size 10). */
export function listMyItineraries(page = 1): Promise<Paginated<MyItinerary>> {
  return apiFetch<Paginated<MyItinerary>>(`/itineraries?page=${page}`);
}

/** Attaches the itinerary to the post, replacing the one attached before. */
export function attachItinerary(postId: string, itineraryId: string): Promise<PostItinerary> {
  return apiFetch<PostItinerary>(`/posts/${encodeURIComponent(postId)}/itinerary`, {
    method: "PATCH",
    json: { itineraryId },
  });
}

/** Why attaching failed, chosen by status code (never by the message text). */
export function attachErrorMessage(error: unknown): string {
  if (!isApiError(error)) return "We couldn't attach the itinerary. Please try again.";
  switch (error.status) {
    case 400:
      return "This itinerary can't be attached. Check the itinerary field, then try again.";
    case 401:
      return "Your session has expired. Log in again, then attach the itinerary.";
    case 403:
      return "You can only attach your own itineraries to your own posts. Choose another itinerary.";
    case 404:
      return "This itinerary or post no longer exists. Choose another itinerary.";
    case NETWORK_ERROR_STATUS:
      return error.message;
    default:
      return "We couldn't attach the itinerary. Please try again.";
  }
}
