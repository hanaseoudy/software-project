import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Link from "next/link";
import { EmptyState, ErrorState } from "@/components/feedback";
import { isApiError } from "@/lib/api";
import { formatAirportDate, formatMoney } from "@/lib/format";
import { countryNames } from "@/app/(public)/authors/[id]/author-api";
import { getPublicItinerary } from "./public-itinerary-api";
import { PublicItineraryActions } from "./public-itinerary-actions";
import type { PublicItinerary, PublicItineraryDay } from "./public-itinerary-types";

// ITN-21 / PDF §9: cookie-free public data is ISR-safe. Interactive controls are client-only.
// Like /blog/[id] and /authors/[id], a cached page is refreshed at most every 60 seconds: after the
// owner hides or deletes an itinerary (or makes a private one public) the old page or the 404 can be
// served for up to a minute. Clone, save and report always go to the backend, which checks visibility.
export const revalidate = 60; // Keep this literal so Next.js applies ISR segment configuration.
export async function generateStaticParams(): Promise<{ id: string }[]> { return []; }
type Props = { params: Promise<{ id: string }> };

async function load(id: string): Promise<{ itinerary: PublicItinerary } | { missing: true } | { error: unknown }> {
  try { return { itinerary: await getPublicItinerary(id) }; }
  catch (error) {
    if (isApiError(error) && [400, 404].includes(error.status)) return { missing: true };
    return { error };
  }
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const result = await load((await params).id);
  return "itinerary" in result ? { title: result.itinerary.title, description: `Public itinerary: ${result.itinerary.title}` } : { title: "Public itinerary" };
}

export default async function PublicItineraryPage({ params }: Props) {
  const id = (await params).id;
  const result = await load(id);
  if ("missing" in result) notFound();
  if ("error" in result) return <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col px-4 py-10"><ErrorState title="We couldn't load this itinerary" error={result.error} backHref="/explore" backLabel="Back to explore" /></main>;
  const { itinerary } = result;
  return <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-8 px-4 py-10 sm:px-6">
    <header className="flex flex-col gap-4">
      <Link href="/explore" className="self-start text-sm underline-offset-4 hover:underline">Back to explore</Link>
      <div className="flex flex-col gap-2"><p className="text-sm font-heading uppercase tracking-widest">Public itinerary</p><h1 className="break-words text-3xl sm:text-4xl">{itinerary.title}</h1>
        <p>{countryNames(itinerary.countryIds).join(", ") || "No countries listed"} · {itinerary.dayCount} {itinerary.dayCount === 1 ? "day" : "days"}</p>
        <p>By <span className="font-heading">{itinerary.author.name ?? "Deleted user"}</span></p>
      </div>
      <PublicItineraryActions id={itinerary.id} />
    </header>
    <BudgetSummary days={itinerary.days} />
    {itinerary.days.length === 0 ? <EmptyState title="No days planned yet" message="This public itinerary does not have any days to display." /> : <section aria-labelledby="days-heading" className="flex flex-col gap-5"><h2 id="days-heading" className="text-2xl">Day-by-day itinerary</h2><div className="flex flex-col gap-6">{itinerary.days.map(day => <DaySection key={day.id} day={day} />)}</div></section>}
  </main>;
}

function DaySection({ day }: { day: PublicItineraryDay }) {
  return <article className="flex flex-col gap-4 rounded-base border-2 border-border bg-secondary-background p-5 shadow-shadow"><header><h3 className="text-xl">Day {day.dayNumber} · {day.cityId}</h3><time dateTime={day.date} className="text-sm">{formatAirportDate(day.date, "UTC")}</time></header>
    {day.activities.length > 0 && <section aria-labelledby={`${day.id}-activities`}><h4 id={`${day.id}-activities`} className="font-heading">Activities</h4><ul className="mt-2 flex flex-col gap-3">{day.activities.map(activity => <li key={activity.id} className="border-l-4 border-terracotta pl-3"><p className="font-heading">{activity.name}{activity.time ? ` · ${activity.time}` : ""}</p>{activity.description && <p>{activity.description}</p>}{activity.cost !== undefined && <p className="text-sm">{activity.currency ? formatMoney(activity.cost, activity.currency) : activity.cost}</p>}</li>)}</ul></section>}
    {day.budgetEntries.length > 0 && <section aria-labelledby={`${day.id}-budget`}><h4 id={`${day.id}-budget`} className="font-heading">Budget entries</h4><ul id={`${day.id}-budget`} className="mt-2 flex flex-col gap-1 text-sm">{day.budgetEntries.map(entry => <li key={entry.id}>{entry.category}: {formatMoney(entry.amount, entry.currency)}{entry.description ? ` · ${entry.description}` : ""}</li>)}</ul></section>}
    {day.transportCosts.length > 0 && <section aria-labelledby={`${day.id}-transport`}><h4 id={`${day.id}-transport`} className="font-heading">Transport</h4><ul id={`${day.id}-transport`} className="mt-2 flex flex-col gap-1 text-sm">{day.transportCosts.map(cost => <li key={cost.id}>{cost.mode}: {cost.fromCityId} → {cost.toCityId} · {formatMoney(cost.amount, cost.currency)}</li>)}</ul></section>}
    {!day.activities.length && !day.budgetEntries.length && !day.transportCosts.length && <p className="text-sm">No activities or costs planned for this day.</p>}
  </article>;
}

function BudgetSummary({ days }: { days: PublicItineraryDay[] }) {
  const totals = new Map<string, number>();
  // One line per category and currency: amounts in different currencies are never added together.
  const categories = new Map<string, { label: string; currency: string; amount: number }>();
  const add = (label: string, currency: string, amount: number) => {
    totals.set(currency, (totals.get(currency) ?? 0) + amount);
    const key = `${label}|${currency}`;
    categories.set(key, { label, currency, amount: (categories.get(key)?.amount ?? 0) + amount });
  };
  for (const day of days) {
    for (const entry of day.budgetEntries) add(entry.category, entry.currency, entry.amount);
    for (const cost of day.transportCosts) add(cost.mode, cost.currency, cost.amount);
  }
  return <section aria-labelledby="budget-summary-heading" className="rounded-base border-2 border-border bg-background p-5"><h2 id="budget-summary-heading" className="text-2xl">Budget summary</h2>{totals.size === 0 ? <p className="mt-2 text-sm">No budget entries or transport costs listed.</p> : <><ul className="mt-3 flex flex-wrap gap-4" aria-label="Budget totals">{[...totals].map(([currency, amount]) => <li key={currency} className="font-heading">{formatMoney(amount, currency)}</li>)}</ul><ul className="mt-3 grid gap-1 text-sm sm:grid-cols-2" aria-label="Budget categories">{[...categories].map(([key, item]) => <li key={key}>{item.label}: {formatMoney(item.amount, item.currency)}</li>)}</ul></>}</section>;
}
