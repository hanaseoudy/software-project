// HTL-1 (HTL-11, HTL-12): one page of hotel search results. No hooks, so the server page
// renders it; GEN-05 page links keep the search in the URL.

import { BedDouble, Hotel, Star } from "lucide-react";
import Link from "next/link";

import { EmptyState } from "@/components/feedback";
import { Pagination } from "@/components/pagination";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { formatMoney } from "@/lib/format";
import type { Paginated } from "@/lib/api";

import { nights, searchQuery, type HotelSearchResult, type HotelSearchValues } from "./search-params";

interface Props {
  data: Paginated<HotelSearchResult>;
  values: HotelSearchValues;
  /** Optional route builder for a feature page that uses this HTL-1 renderer. */
  resultsHref?: (page: number) => string;
  /** Optional detail query when the caller already owns the stay dates. */
  detailQuery?: string;
}

function plural(count: number, one: string, many = `${one}s`) {
  return `${count} ${count === 1 ? one : many}`;
}

export function HotelResults({ data, values, resultsHref, detailQuery }: Props) {
  if (data.items.length === 0) {
    return (
      <EmptyState
        variant="search"
        icon={Hotel}
        title="No hotels found"
        message={
          data.total > 0
            ? "There are no results on this page. Go back to the first page."
            : "No hotel has enough free rooms for these dates and guests. Try other dates, fewer rooms or wider filters."
        }
        action={
          data.total > 0 ? (
            <Link href={`/hotels?${searchQuery(values)}`} className={buttonVariants()}>
              First page
            </Link>
          ) : undefined
        }
      />
    );
  }

  const stay = nights(values.checkIn, values.checkOut);
  const detailsQuery = detailQuery ?? new URLSearchParams({ checkIn: values.checkIn, checkOut: values.checkOut }).toString();

  return (
    <section aria-labelledby="results-heading" className="flex flex-col gap-4">
      <h2 id="results-heading" className="text-2xl">
        {plural(data.total, "hotel")} found
      </h2>
      <p className="text-sm">
        {values.checkIn} to {values.checkOut} · {plural(stay, "night")} · {plural(Number(values.guests), "guest")} ·{" "}
        {plural(Number(values.rooms), "room")}. Prices are per night for the cheapest free room.
      </p>
      <ul className="flex flex-col gap-4">
        {data.items.map((hotel) => (
          <li
            key={hotel.id}
            className="flex flex-col overflow-hidden rounded-base border-2 border-border bg-secondary-background shadow-shadow sm:flex-row"
          >
            <div className="flex h-44 shrink-0 items-center justify-center border-b-2 border-border bg-background sm:h-auto sm:w-56 sm:border-r-2 sm:border-b-0">
              {hotel.image ? (
                // Uploaded photos come from /api/uploads (proxied); next/image would need remote config.
                // eslint-disable-next-line @next/next/no-img-element
                <img src={hotel.image} alt={`Photo of ${hotel.name}`} className="h-full w-full object-cover" />
              ) : (
                <span className="flex flex-col items-center gap-1 text-sm">
                  <Hotel aria-hidden="true" className="size-8" />
                  No photo yet
                </span>
              )}
            </div>
            <div className="flex flex-1 flex-col gap-3 p-4 sm:flex-row sm:justify-between">
              <div className="flex flex-col gap-2">
                <h3 className="font-display text-xl">{hotel.name}</h3>
                <p className="text-sm">{hotel.address}</p>
                <p className="flex flex-wrap items-center gap-2 text-sm">
                  <Badge variant="neutral">{hotel.starRating}-star hotel</Badge>
                  {hotel.reviewCount > 0 ? (
                    <span className="flex items-center gap-1">
                      <Star aria-hidden="true" className="size-4" />
                      {hotel.averageRating.toFixed(1)} / 5 ({plural(hotel.reviewCount, "review")})
                    </span>
                  ) : (
                    <span>No reviews yet</span>
                  )}
                </p>
                <p className="flex items-center gap-1 text-sm">
                  <BedDouble aria-hidden="true" className="size-4" />
                  {plural(hotel.availableRooms, "room")} free for your stay
                </p>
              </div>
              <div className="flex flex-col gap-2 sm:items-end sm:text-right">
                <p>
                  <span className="text-sm">From </span>
                  <span className="font-heading text-lg">{formatMoney(hotel.lowestPricePerNight, "USD")}</span>
                  <span className="text-sm"> per night</span>
                </p>
                <Link
                  href={`/hotels/${encodeURIComponent(hotel.id)}?${detailsQuery}`}
                  className={buttonVariants()}
                  aria-label={`See rooms at ${hotel.name}`}
                >
                  See rooms
                </Link>
              </div>
            </div>
          </li>
        ))}
      </ul>
      <Pagination
        page={data.page}
        totalPages={data.totalPages}
        label="Hotel results pages"
        getPageHref={(page) => resultsHref?.(page) ?? `/hotels?${searchQuery(values, page)}`}
      />
    </section>
  );
}
