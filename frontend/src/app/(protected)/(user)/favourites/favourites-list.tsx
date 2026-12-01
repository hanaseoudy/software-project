"use client";

// BON-02: my saved hotels and public itineraries (one page of 10 from the server page,
// newest first), each with "Remove" (GEN-03 confirmation, DELETE /api/favourites/:type/:id).

import { Hotel, Map as MapIcon, Star } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import { ConfirmDialog } from "@/components/dialogs";
import { useToast } from "@/components/feedback";
import { favouriteHref, removeFavourite, type FavouriteItem, type FavouritesPage } from "@/components/favourites";
import { Pagination, pageHref } from "@/components/pagination";
import { getCountries } from "@/components/reference-data";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

export const FAVOURITES_PATH = "/favourites";

function formatDate(value: string | undefined, utc = false): string {
  if (!value) return "";
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? ""
    : date.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", ...(utc ? { timeZone: "UTC" } : {}) });
}

/** The name a saved item is shown with (unavailable items have no details). */
export function favouriteName(item: FavouriteItem): string {
  if (item.type === "hotel") return item.name ?? "Saved hotel";
  return item.title ?? "Saved itinerary";
}

export function FavouritesList({ initial }: { initial: FavouritesPage }) {
  const router = useRouter();
  const toast = useToast();
  const [items, setItems] = useState(initial.items);
  const [countryNames, setCountryNames] = useState<Record<string, string>>({});

  // Country names for the itineraries (the same cached list as the shared country picker).
  useEffect(() => {
    if (!initial.items.some((i) => i.type === "itinerary")) return;
    let active = true;
    getCountries().then(
      (list) => active && setCountryNames(Object.fromEntries(list.map((c) => [c.code, c.name]))),
      () => undefined, // the codes are shown instead
    );
    return () => {
      active = false;
    };
  }, [initial.items]);

  async function remove(item: FavouriteItem) {
    // errors are shown in the confirm dialog, which stays open for a retry
    await removeFavourite(item.type, item.id);
    const left = items.filter((i) => !(i.type === item.type && i.id === item.id));
    setItems(left);
    toast.success("Removed from your favourites");
    if (left.length === 0 && initial.page > 1) router.push(pageHref(FAVOURITES_PATH, null, initial.page - 1));
    else router.refresh();
  }

  return (
    <div className="flex flex-col gap-5">
      <p className="text-sm" aria-live="polite">
        {initial.total} saved {initial.total === 1 ? "item" : "items"}
      </p>
      <ul aria-label="My favourites" className="flex flex-col gap-3">
        {items.map((item) => {
          const name = favouriteName(item);
          const label = item.type === "hotel" ? "Hotel" : "Itinerary";
          return (
            <li
              key={`${item.type}-${item.id}`}
              className="flex flex-col gap-3 rounded-base border-2 border-border bg-secondary-background p-4 text-foreground shadow-shadow sm:flex-row sm:items-start"
            >
              {item.type === "hotel" && item.available && item.image ? (
                // eslint-disable-next-line @next/next/no-img-element -- backend upload URL (GEN-08), served through /api
                <img
                  src={item.image}
                  alt=""
                  className="aspect-[4/3] w-full shrink-0 rounded-base border-2 border-border object-cover sm:w-36"
                />
              ) : (
                <span
                  aria-hidden="true"
                  className="hidden size-14 shrink-0 items-center justify-center rounded-base border-2 border-border bg-background sm:flex"
                >
                  {item.type === "hotel" ? <Hotel className="size-6" /> : <MapIcon className="size-6" />}
                </span>
              )}

              <div className="flex min-w-0 flex-1 flex-col gap-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-heading uppercase tracking-wide">{label}</span>
                  {!item.available && <Badge className="bg-mustard font-heading">No longer available</Badge>}
                </div>
                <h2 className="font-display text-lg [overflow-wrap:anywhere]">
                  {item.available ? (
                    <Link href={favouriteHref(item.type, item.id)} className="underline-offset-2 hover:underline">
                      {name}
                    </Link>
                  ) : (
                    name
                  )}
                </h2>
                {item.available && item.type === "hotel" && (
                  <p className="flex flex-wrap items-center gap-x-3 text-sm">
                    {item.starRating ? (
                      <span className="inline-flex items-center gap-1">
                        <Star aria-hidden="true" className="size-4" /> {item.starRating}-star hotel
                      </span>
                    ) : null}
                    <span>
                      {/* ratings are 1 to 5, so 0 (or none) means no reviews yet */}
                      {item.averageRating ? `Guest rating ${item.averageRating.toFixed(1)} / 5` : "No reviews yet"}
                    </span>
                  </p>
                )}
                {item.available && item.type === "itinerary" && (
                  <p className="text-sm">
                    {(item.countryIds ?? []).map((code) => countryNames[code] ?? code).join(", ")}
                    {item.startDate ? ` · starts ${formatDate(item.startDate, true)}` : ""}
                  </p>
                )}
                {!item.available && (
                  <p className="text-sm">
                    {item.type === "hotel"
                      ? "This hotel is no longer available. You can remove it from your favourites."
                      : "This itinerary is no longer public. You can remove it from your favourites."}
                  </p>
                )}
                <p className="text-xs" suppressHydrationWarning>
                  Saved on {formatDate(item.favouritedAt)}
                </p>
              </div>

              <ConfirmDialog
                trigger={
                  <Button type="button" variant="neutral" size="sm" className="self-start" aria-label={`Remove ${name} from favourites`}>
                    Remove
                  </Button>
                }
                title="Remove from favourites?"
                description={`"${name}" will be removed from your favourites. You can save it again at any time.`}
                confirmLabel="Remove from favourites"
                dismissLabel="Keep it"
                pendingLabel="Removing…"
                onConfirm={() => remove(item)}
              />
            </li>
          );
        })}
      </ul>
      <Pagination
        page={initial.page}
        totalPages={initial.totalPages}
        getPageHref={(p) => pageHref(FAVOURITES_PATH, null, p)}
      />
    </div>
  );
}
