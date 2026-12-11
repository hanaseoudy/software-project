import Link from "next/link";
import { Map } from "lucide-react";

import { EmptyState, ErrorState } from "@/components/feedback";
import { Pagination } from "@/components/pagination";
import { buttonVariants } from "@/components/ui/button";
import { isApiError } from "@/lib/api";

import { explorePath, type ExploreResult, type ExploreValues } from "./explore-data";

const regionNames = new Intl.DisplayNames(["en"], { type: "region" });
/** Country codes (ISO 3166, e.g. "EG") as names; unknown codes stay as they are. */
export function countryName(code: string): string {
  try { return regionNames.of(code) ?? code; } catch { return code; }
}
export const publicItineraryHref = (id: string) => `/explore/${encodeURIComponent(id)}`;

function formatDate(value: string): string {
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isNaN(date.getTime()) ? value : new Intl.DateTimeFormat("en", { dateStyle: "medium", timeZone: "UTC" }).format(date);
}

export function ExploreResults({ data, values }: { data: ExploreResult; values: ExploreValues }) {
  if (data.items.length === 0) {
    return data.total > 0 ? (
      <EmptyState icon={Map} title="There are no itineraries on this page" message="Try the first page to see matching public itineraries." action={<Link href={explorePath(values)} className={buttonVariants()}>Go to the first page</Link>} />
    ) : <EmptyState variant="search" title="No public itineraries found" message="Try a different keyword or remove some filters." action={<Link href={explorePath({ keyword: "", country: "", city: "", minDays: "", maxDays: "" })} className={buttonVariants({ variant: "secondary" })}>Clear filters</Link>} />;
  }

  const first = (data.page - 1) * data.pageSize + 1;
  const last = first + data.items.length - 1;
  return (
    <section className="flex flex-col gap-5" aria-label="Public itineraries">
      <p className="text-sm">Showing {first}-{last} of {data.total} public {data.total === 1 ? "itinerary" : "itineraries"}</p>
      <ul aria-label="Public itinerary results" className="grid gap-5 md:grid-cols-2">
        {data.items.map((item) => (
          <li key={item.id} className="flex min-w-0 flex-col gap-3 rounded-base border-2 border-border bg-background p-5 shadow-shadow">
            <h2 className="text-2xl [overflow-wrap:anywhere]"><Link href={publicItineraryHref(item.id)} className="underline">{item.title}</Link></h2>
            <dl className="grid gap-2 text-sm sm:grid-cols-2">
              <div><dt className="font-heading">Duration</dt><dd>{item.dayCount} {item.dayCount === 1 ? "day" : "days"}</dd></div>
              <div><dt className="font-heading">Starts</dt><dd><time dateTime={item.startDate}>{formatDate(item.startDate)}</time></dd></div>
              <div className="sm:col-span-2"><dt className="font-heading">Countries</dt><dd>{item.countryIds.length ? item.countryIds.map(countryName).join(", ") : "Not specified"}</dd></div>
            </dl>
            <Link href={publicItineraryHref(item.id)} className={`mt-auto self-start ${buttonVariants({ variant: "secondary" })}`} aria-label={`View itinerary: ${item.title}`}>View itinerary</Link>
          </li>
        ))}
      </ul>
      <Pagination page={data.page} totalPages={data.totalPages} label="Public itinerary pages" getPageHref={(page) => explorePath(values, page)} />
    </section>
  );
}

export function ExploreFailure({ error, href }: { error: unknown; href: string }) {
  return <ErrorState title="We couldn't load public itineraries" message={isApiError(error) ? error.message : undefined} backHref={href} backLabel="Try again" />;
}
