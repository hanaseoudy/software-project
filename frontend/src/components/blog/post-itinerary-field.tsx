"use client";

// BLG-13 (optional): the "Itinerary" section of the shared post form, on /blog/new and /blog/[id]/edit.
// The author picks ONE of their own itineraries (GET /api/itineraries, ITN-03). The list is loaded only
// when the author asks for it, so the editor makes no extra request when the field is not used. It starts
// with the first 10 and "Load more itineraries" adds the next page until the last one (GEN-05).
// The form attaches the chosen itinerary once the post is saved (PATCH /api/posts/:id/itinerary).
//   <PostItineraryField value={itineraryId} onChange={setItineraryId} disabled={disabled} errors={errors} />

import Link from "next/link";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";

import { EmptyState, ErrorState, LoadingState } from "@/components/feedback";
import { ReferenceSelect } from "@/components/reference-data/reference-select";
import { Button, buttonVariants } from "@/components/ui/button";
import type { FieldErrors } from "@/lib/api";

import { listMyItineraries, type MyItinerary } from "./itinerary-api";

/** ITN-01: where a new itinerary is created (opened in a new tab, so the post being written is kept). */
export const NEW_ITINERARY_HREF = "/itineraries/new";

export interface PostItineraryFieldProps {
  /** The chosen itinerary id, or "" for none. */
  value: string;
  onChange: (itineraryId: string) => void;
  disabled?: boolean;
  /** The backend's 400 field errors; `itineraryId` is shown under the select (GEN-02). */
  errors?: FieldErrors;
  /** An extra sentence under the legend, e.g. on the edit page. */
  note?: ReactNode;
}

type Load = { state: "idle" } | { state: "loading" } | { state: "failed"; error: unknown } | { state: "loaded" };

const plural = (count: number) => `${count} ${count === 1 ? "itinerary" : "itineraries"}`;

export function PostItineraryField({ value, onChange, disabled = false, errors, note }: PostItineraryFieldProps) {
  const selectId = useId();
  const [load, setLoad] = useState<Load>({ state: "idle" });
  const [items, setItems] = useState<MyItinerary[]>([]);
  const [page, setPage] = useState(0);
  const [totalPages, setTotalPages] = useState(0);
  const [moreLoading, setMoreLoading] = useState(false);
  const [moreError, setMoreError] = useState<unknown>(null);
  const [announcement, setAnnouncement] = useState("");
  const alive = useRef(true);
  const focusSelect = useRef(false);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  useEffect(() => {
    if (!focusSelect.current || load.state !== "loaded") return;
    focusSelect.current = false;
    document.getElementById(selectId)?.focus();
  });

  async function loadFirst() {
    setLoad({ state: "loading" });
    try {
      const first = await listMyItineraries(1);
      if (!alive.current) return;
      setItems(first.items);
      setPage(first.page);
      setTotalPages(first.totalPages);
      setLoad({ state: "loaded" });
      setAnnouncement(first.items.length > 0 ? `${plural(first.total)}. Showing ${first.items.length}.` : "");
      focusSelect.current = first.items.length > 0;
    } catch (error) {
      if (alive.current) setLoad({ state: "failed", error });
    }
  }

  async function loadMore() {
    if (moreLoading) return;
    setMoreLoading(true);
    setMoreError(null);
    try {
      const next = await listMyItineraries(page + 1);
      if (!alive.current) return;
      // The list may change between pages: an itinerary already listed is not listed twice.
      const known = new Set(items.map((item) => item.id));
      const added = next.items.filter((item) => !known.has(item.id));
      setItems([...items, ...added]);
      setPage(next.page);
      setTotalPages(next.totalPages);
      setAnnouncement(`${plural(added.length)} added to the list.`);
    } catch (error) {
      if (alive.current) setMoreError(error);
    } finally {
      if (alive.current) setMoreLoading(false);
    }
  }

  return (
    <fieldset className="flex min-w-0 flex-col gap-3">
      <legend className="mb-2 text-sm font-heading">Itinerary (optional)</legend>
      <p className="text-sm">
        Attach one of your itineraries to this post. It is attached after the post is saved.{note ? <> {note}</> : null}
      </p>

      {load.state === "idle" && (
        <div>
          <Button type="button" variant="secondary" disabled={disabled} onClick={loadFirst}>
            Choose an itinerary
          </Button>
        </div>
      )}

      {load.state === "loading" && <LoadingState label="Loading your itineraries…" />}

      {load.state === "failed" && (
        <ErrorState title="We couldn't load your itineraries" error={load.error} onRetry={loadFirst} hideBack />
      )}

      {load.state === "loaded" && items.length === 0 && (
        <EmptyState
          headingLevel={3}
          title="You have no itineraries yet"
          message="Create one, then check again to attach it."
          action={
            <div className="flex flex-wrap gap-3">
              <Link href={NEW_ITINERARY_HREF} target="_blank" rel="noopener" className={buttonVariants()}>
                Create an itinerary (opens in a new tab)
              </Link>
              <Button type="button" variant="secondary" disabled={disabled} onClick={loadFirst}>
                Check again
              </Button>
            </div>
          }
        />
      )}

      {load.state === "loaded" && items.length > 0 && (
        <>
          <ReferenceSelect
            id={selectId}
            name="itineraryId"
            label="Itinerary"
            placeholder="No itinerary"
            options={items.map((item) => ({
              value: item.id,
              label: `${item.title} (${item.visibility === "PUBLIC" ? "public" : "private"})`,
            }))}
            value={value}
            onChange={onChange}
            disabled={disabled}
            error={errors?.itineraryId}
          />
          {moreLoading && <LoadingState label="Loading more itineraries…" />}
          {moreError !== null && !moreLoading && (
            <ErrorState title="We couldn't load more itineraries" error={moreError} onRetry={loadMore} hideBack />
          )}
          {page < totalPages && moreError === null && (
            <div>
              <Button type="button" variant="neutral" disabled={disabled || moreLoading} onClick={loadMore}>
                Load more itineraries
              </Button>
            </div>
          )}
        </>
      )}

      <p aria-live="polite" className="sr-only">
        {announcement}
      </p>
    </fieldset>
  );
}
