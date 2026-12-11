import { getBackendUrl } from "@/lib/api/backend-url";
import { readBody, toApiError } from "@/lib/api/errors";
import { toApiPath } from "@/lib/api/request";
import type { PublicItinerary } from "./public-itinerary-types";

export const PUBLIC_ITINERARY_REVALIDATE_SECONDS = 60;

export function publicItineraryPath(id: string): string {
  return `/itineraries/public/${encodeURIComponent(id)}`;
}

/** Cookie-free public read: using serverFetch here would opt the ISR page into per-user rendering. */
export async function getPublicItinerary(id: string): Promise<PublicItinerary> {
  const response = await fetch(getBackendUrl() + toApiPath(publicItineraryPath(id)), {
    headers: { Accept: "application/json" },
    next: { revalidate: PUBLIC_ITINERARY_REVALIDATE_SECONDS },
  });
  const body = await readBody(response);
  if (!response.ok) throw toApiError(response.status, body);
  return body as PublicItinerary;
}
