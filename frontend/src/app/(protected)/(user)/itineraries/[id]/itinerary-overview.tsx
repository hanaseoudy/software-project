"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { ConfirmDialog } from "@/components/dialogs";
import { ErrorState, Spinner, useToast } from "@/components/feedback";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { apiFetch, isApiError, type ApiFetchInit } from "@/lib/api";

import { AddDayForm } from "./add-day-form";
import { CityGroups } from "./city-groups";
import { ExportPdfButton } from "./export-pdf-button";
import { LinkedBookings } from "./linked-bookings";
import type { BookingLinksPage } from "./booking-links-data";
import { countryLabel, dateLabel, itineraryPath, readOverview, type OverviewData } from "./overview-data";

export function ItineraryOverview({ initial, initialBookings, initialBookingsError }: { initial: OverviewData; initialBookings?: BookingLinksPage; initialBookingsError?: string }) {
  const [data, setData] = useState(initial);
  const [pending, setPending] = useState(false);
  const [stale, setStale] = useState(false);
  const [deleted, setDeleted] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const lock = useRef(false);
  const mounted = useRef(true);
  const router = useRouter();
  const toast = useToast();
  const path = itineraryPath(initial.itinerary.id);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);

  async function reload() {
    const next = await readOverview(apiFetch, initial.itinerary.id);
    if (mounted.current) { setData(next); setStale(false); }
  }
  async function refresh() {
    if (lock.current) return;
    lock.current = true; setPending(true); setError(null);
    try { await reload(); }
    catch (cause) {
      if (mounted.current) {
        setStale(true);
        setError(isApiError(cause) ? cause.message : "We couldn't refresh this itinerary.");
      }
    } finally { lock.current = false; if (mounted.current) setPending(false); }
  }
  async function mutate(url: string, init: ApiFetchInit, success: string, deleting = false) {
    if (lock.current || stale) throw new Error("Wait for the itinerary to finish refreshing.");
    lock.current = true; setPending(true); setError(null);
    let succeeded = false;
    try {
      await apiFetch(url, init);
      succeeded = true;
      if (deleting) {
        if (mounted.current) { setDeleted(true); toast.success(success); router.replace("/itineraries"); router.refresh(); }
        return;
      }
      await reload();
      if (mounted.current) toast.success(success);
    } catch (cause) {
      // A failed network request or uncertain commit may already have changed data.
      // Never replay a mutation automatically. Refetch authoritative state first.
      if (!succeeded) {
        try { await reload(); }
        catch { if (mounted.current) setStale(true); }
      } else if (mounted.current) setStale(true);
      if (mounted.current) {
        setError(succeeded
          ? "The change was saved, but the current itinerary could not be loaded. Refresh before making more changes."
          : isApiError(cause) ? cause.message : "We couldn't complete the request. Refresh to check the current itinerary.");
      }
      throw cause;
    } finally { if (!deleting || !succeeded) lock.current = false; if (mounted.current) setPending(false); }
  }

  if (deleted) return <main className="mx-auto w-full max-w-5xl px-4 py-10"><p role="status">Itinerary deleted. Returning to My Itineraries...</p></main>;
  if (stale) return <main className="mx-auto w-full max-w-5xl px-4 py-10">
    <ErrorState title="Refresh this itinerary before continuing" message={error ?? "The displayed data may be out of date."}
      onRetry={refresh} hideBack />
  </main>;

  const { itinerary } = data;
  const move = (dayId: string, newPosition: number) => {
    void mutate(`${path}/days/reorder`, { method: "PATCH", json: { dayId, newPosition } }, "Day moved. Dates and groups refreshed.").catch(() => {});
  };
  return <main className="mx-auto flex w-full max-w-5xl flex-col gap-8 px-4 py-10 sm:px-6" aria-busy={pending || undefined}>
    <header className="flex min-w-0 flex-col gap-4">
      <p className="text-sm font-heading uppercase tracking-widest">Your itinerary</p>
      <h1 className="break-words font-display text-3xl sm:text-4xl">{itinerary.title}</h1>
      <p className="break-words">{itinerary.countryIds.map(countryLabel).join(", ")}</p>
      {itinerary.originalAuthorName !== undefined && <p className="text-sm">Cloned from an itinerary by <span className="font-heading">{itinerary.originalAuthorName || "an unknown author"}</span></p>}
      <dl className="flex flex-wrap gap-x-8 gap-y-3">
        <div><dt className="text-sm">Start date</dt><dd><time dateTime={itinerary.startDate}>{dateLabel(itinerary.startDate)}</time></dd></div>
        <div><dt className="text-sm">Duration</dt><dd>{data.days.length} {data.days.length === 1 ? "day" : "days"}</dd></div>
        <div><dt className="text-sm">Visibility</dt><dd><Badge variant="neutral">{itinerary.visibility === "PUBLIC" ? "Public" : "Private"}</Badge></dd></div>
      </dl>
      <div className="flex flex-wrap gap-3">
        <Link href={`${path}/edit`} className={buttonVariants({ variant: "secondary" })}>Edit itinerary</Link>
        <ExportPdfButton itineraryId={itinerary.id} title={itinerary.title} />
        <Button type="button" disabled={pending} onClick={() => void mutate(path, {
          method: "PATCH", json: { visibility: itinerary.visibility === "PUBLIC" ? "PRIVATE" : "PUBLIC" },
        }, "Visibility updated.").catch(() => {})}>
          Make {itinerary.visibility === "PUBLIC" ? "Private" : "Public"}
        </Button>
        <Button type="button" variant="secondary" disabled={pending} onClick={() => void refresh()}>Refresh itinerary</Button>
        <ConfirmDialog trigger={<Button type="button" variant="neutral" disabled={pending}>Delete itinerary</Button>}
          title="Delete this itinerary?" description="This permanently deletes this itinerary and its days and associated records. Copies made by others are unaffected."
          confirmLabel="Delete itinerary" onConfirm={() => mutate(path, { method: "DELETE" }, "Itinerary deleted.", true)} />
      </div>
      <Link href="/itineraries" className="self-start text-sm underline">Back to My Itineraries</Link>
    </header>
    {pending && <p role="status" className="flex items-center gap-2"><Spinner />Updating your itinerary...</p>}
    {error && <div role="alert" className="flex flex-col items-start gap-3 rounded-base border-2 border-border p-4">
      <p>{error}</p><Button type="button" variant="secondary" disabled={pending} onClick={() => void refresh()}>Refresh current data</Button>
    </div>}
    <section aria-labelledby="city-groups-title" className="flex min-w-0 flex-col gap-4">
      <h2 id="city-groups-title" className="font-display text-2xl">Days &amp; city groups</h2>
      <p className="text-sm">Consecutive city stays and budget subtotals from your current itinerary. Each currency is shown separately.</p>
      <CityGroups data={data} disabled={pending} onMove={move}
        onDelete={dayId => mutate(`${path}/days/${encodeURIComponent(dayId)}`, { method: "DELETE" }, "Day deleted. Dates and groups refreshed.")} />
    </section>
    <AddDayForm count={data.days.length} disabled={pending}
      onAdd={body => mutate(`${path}/days`, { method: "POST", json: body }, "Day added.")} />
    {(initialBookings || initialBookingsError) && <LinkedBookings itineraryId={initial.itinerary.id} days={data.days} initial={initialBookings} initialError={initialBookingsError} />}
    <section aria-labelledby="plan-next-title" className="rounded-base border-2 border-border bg-secondary-background p-5">
      <h2 id="plan-next-title" className="font-display text-xl">Plan the rest of your trip</h2>
      <div className="mt-4 flex flex-wrap gap-3">
        <Link href={`${path}/budget`} className={buttonVariants({ variant: "secondary" })}>Budget</Link>
        <Link href={`${path}/hotels`} className={buttonVariants({ variant: "secondary" })}>Hotel search</Link>
        <Link href={`${path}/flights`} className={buttonVariants({ variant: "secondary" })}>Flight search</Link>
      </div>
    </section>
  </main>;
}
