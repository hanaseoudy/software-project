// BON-02 favourites (registered users only; the backend rejects other roles with 403).
//   GET    /api/favourites?type=&page=     -> Paginated<FavouriteItem>, newest first, 10 per page
//   PUT    /api/favourites/:type/:id       -> save (saving twice changes nothing)
//   DELETE /api/favourites/:type/:id       -> remove (404 when it was not saved)

import { apiFetch, isApiError, type Paginated } from "@/lib/api";

export type FavouriteType = "hotel" | "itinerary";

interface FavouriteBase {
  type: FavouriteType;
  id: string;
  favouritedAt: string;
  /** false when the hotel was deactivated or the itinerary made private or hidden: no details then. */
  available: boolean;
}

export interface HotelFavourite extends FavouriteBase {
  type: "hotel";
  name?: string;
  starRating?: number | null;
  averageRating?: number | null;
  image?: string | null;
}

export interface ItineraryFavourite extends FavouriteBase {
  type: "itinerary";
  title?: string;
  countryIds?: string[];
  startDate?: string;
}

export type FavouriteItem = HotelFavourite | ItineraryFavourite;
export type FavouritesPage = Paginated<FavouriteItem>;

const path = (type: FavouriteType, id: string) => `/favourites/${type}/${encodeURIComponent(id)}`;

/** Where a saved item is shown: the hotel page or the public itinerary page. */
export function favouriteHref(type: FavouriteType, id: string): string {
  return type === "hotel" ? `/hotels/${encodeURIComponent(id)}` : `/explore/${encodeURIComponent(id)}`;
}

export function saveFavourite(type: FavouriteType, id: string): Promise<unknown> {
  return apiFetch(path(type, id), { method: "PUT" });
}

/** Removes it; "not in your favourites" (404) already is the wanted result. */
export async function removeFavourite(type: FavouriteType, id: string): Promise<void> {
  try {
    await apiFetch(path(type, id), { method: "DELETE" });
  } catch (error) {
    if (isApiError(error) && error.status === 404) return;
    throw error;
  }
}

/** Safety stop in case the backend ever reports a wrong totalPages. */
const MAX_PAGES = 50;

/**
 * Whether this item is in my favourites. There is no single-item endpoint, so this reads
 * my favourites of that type page by page (newest first) until it finds the item.
 */
export async function isFavourite(type: FavouriteType, id: string): Promise<boolean> {
  for (let page = 1; page <= MAX_PAGES; page++) {
    const result = await apiFetch<FavouritesPage>(`/favourites?type=${type}&page=${page}`);
    if (result.items.some((item) => item.id === id)) return true;
    if (page >= result.totalPages) return false;
  }
  return false;
}
