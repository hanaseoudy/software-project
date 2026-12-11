import { ArrowUpRight, CalendarDays, Globe2, LockKeyhole, MapPin } from "lucide-react";
import Link from "next/link";

import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader } from "@/components/ui/card";

import { countryName, itineraryHref, startDateLabel, type MyItinerary } from "./my-itineraries-data";

export function ItineraryCard({ itinerary }: { itinerary: MyItinerary }) {
  const isPublic = itinerary.visibility === "PUBLIC";
  const VisibilityIcon = isPublic ? Globe2 : LockKeyhole;
  return (
    <Link href={itineraryHref(itinerary.id)} aria-label={`Open itinerary editor: ${itinerary.title}`}
      className="group block h-full rounded-base focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ring">
      <Card className="h-full transition-transform group-hover:-translate-y-1 motion-reduce:transform-none">
        <CardHeader className="gap-3">
          <Badge variant="neutral" className={isPublic ? "bg-mustard" : "bg-sage"}>
            <VisibilityIcon aria-hidden="true" />{isPublic ? "Public" : "Private"}
          </Badge>
          <h2 className="break-words font-display text-2xl text-burgundy">{itinerary.title}</h2>
          <p className="flex items-start gap-2 text-sm">
            <MapPin aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
            <span className="min-w-0 break-words">{itinerary.countryIds.map(countryName).join(", ") || "No countries selected"}</span>
          </p>
        </CardHeader>
        <CardContent className="mt-auto flex flex-col gap-4">
          <dl className="grid grid-cols-2 gap-3 border-t-2 border-border pt-4 text-sm">
            <div><dt className="flex items-center gap-1"><CalendarDays aria-hidden="true" className="size-4" />Start date</dt>
              <dd className="mt-1"><time dateTime={itinerary.startDate}>{startDateLabel(itinerary.startDate)}</time></dd></div>
            <div><dt>Duration</dt><dd className="mt-1">{itinerary.dayCount} {itinerary.dayCount === 1 ? "day" : "days"}</dd></div>
          </dl>
          <span className="flex items-center gap-2 text-sm font-heading text-burgundy">
            Open itinerary editor <ArrowUpRight aria-hidden="true" className="size-4" />
          </span>
        </CardContent>
      </Card>
    </Link>
  );
}
