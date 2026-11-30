// BON-02 favourites (registered users only; the backend rejects other roles with 403).
//   GET    /api/favourites?type=&page=     -> Paginated<FavouriteItem>, newest first, 10 per page
//   PUT    /api/favourites/:type/:id       -> save (saving twice changes nothing)
//   DELETE /api/favourites/:type/:id       -> remove (404 when it was not saved)
//   GET    /api/favourites/:type/:id       -> { favourite: boolean } (the Save button's starting state)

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

/** Whether this item is in my favourites (GET /api/favourites/:type/:id: one request). */
export async function isFavourite(type: FavouriteType, id: string): Promise<boolean> {
  const result = await apiFetch<{ favourite: boolean }>(path(type, id));
  return result.favourite === true;
}
