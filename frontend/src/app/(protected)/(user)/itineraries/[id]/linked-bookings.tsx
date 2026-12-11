"use client";

import { useEffect, useRef, useState } from "react";
import { ConfirmDialog } from "@/components/dialogs";
import { EmptyState, ErrorState, Spinner } from "@/components/feedback";
import { FormField } from "@/components/forms/form-field";
import { Pagination } from "@/components/pagination";
import { Button } from "@/components/ui/button";
import { apiFetch, isApiError } from "@/lib/api";
import { formatMoney } from "@/lib/format";
import type { OverviewDay } from "./overview-data";
import { bookingLinksPagePath, bookingLinksPath, eligible, matchingDays, type BookingLinksPage, type EligibleBooking, type FlightBookingsPage, type HotelBookingsPage, type ItineraryBookingLink } from "./booking-links-data";

type Props = { itineraryId: string; days: OverviewDay[]; initial?: BookingLinksPage; initialError?: string };

export function LinkedBookings({ itineraryId, days, initial, initialError }: Props) {
  const [links, setLinks] = useState(initial?.items ?? []);
  const [page, setPage] = useState(initial?.page ?? 1);
  const [totalPages, setTotalPages] = useState(initial?.totalPages ?? 0);
  const [total, setTotal] = useState(initial?.total ?? 0);
  const [error, setError] = useState(initialError ?? "");
  const [loading, setLoading] = useState(false);
  const [type, setType] = useState<"flight" | "hotel">("flight");
  const [choices, setChoices] = useState<EligibleBooking[]>([]);
  const [selected, setSelected] = useState("");
  const [selectedChoice, setSelectedChoice] = useState<EligibleBooking | null>(null);
  const [dayIds, setDayIds] = useState<string[]>([]);
  const [loadingChoices, setLoadingChoices] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const inFlight = useRef(false);
  // GEN-05: loads one page of links. After an unlink empties the last page, move back to the new last page.
  const refresh = async (target = page) => {
    setLoading(true); setError("");
    try {
      let result = await apiFetch<BookingLinksPage>(bookingLinksPagePath(itineraryId, target));
      if (result.items.length === 0 && result.page > 1 && result.totalPages > 0) result = await apiFetch<BookingLinksPage>(bookingLinksPagePath(itineraryId, result.totalPages));
      setLinks(result.items); setPage(result.page); setTotalPages(result.totalPages); setTotal(result.total);
    }
    catch (cause) { setError(isApiError(cause) ? cause.message : "We couldn't load linked bookings."); }
    finally { setLoading(false); }
  };
  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const groups = type === "flight" ? ["upcoming", "past"] : ["upcoming", "past"];
        const firstPages = await Promise.all(groups.map(group => type === "flight"
          ? apiFetch<FlightBookingsPage>(`/flight-bookings?group=${group}&page=1`)
          : apiFetch<HotelBookingsPage>(`/hotel-bookings?group=${group}&page=1`)));
        const laterPages = await Promise.all(firstPages.flatMap((page, index) => {
          const pageCount = page.pageSize > 0 ? Math.ceil(page.total / page.pageSize) : 0;
          return Array.from({ length: Math.max(0, pageCount - 1) }, (_, offset) => {
            const group = groups[index];
            return type === "flight"
              ? apiFetch<FlightBookingsPage>(`/flight-bookings?group=${group}&page=${offset + 2}`)
              : apiFetch<HotelBookingsPage>(`/hotel-bookings?group=${group}&page=${offset + 2}`);
          });
        }));
        const pages = [...firstPages, ...laterPages];
        const all: EligibleBooking[] = [];
        for (const page of pages) {
          const pageItems = page.items.filter(item => eligible(item.status));
          if (type === "flight") all.push(...pageItems.map(booking => ({ type, booking } as EligibleBooking)));
          else all.push(...pageItems.map(booking => ({ type, booking } as EligibleBooking)));
        }
        if (active) setChoices(all);
      } catch (cause) { if (active) setError(isApiError(cause) ? cause.message : "We couldn't load eligible bookings."); }
      finally { if (active) setLoadingChoices(false); }
    };
    void load(); return () => { active = false; };
  }, [type]);
  const submit = async () => {
    if (inFlight.current || !selectedChoice || dayIds.length === 0) return;
    inFlight.current = true; setSubmitting(true); setError("");
    try {
      await apiFetch(bookingLinksPath(itineraryId), { method: "POST", json: { bookingType: selectedChoice.type, bookingId: selectedChoice.booking.id, dayIds } });
      await refresh(); setSelected(""); setDayIds([]);
    } catch (cause) { setError(isApiError(cause) ? cause.message : "We couldn't link that booking."); }
    finally { inFlight.current = false; setSubmitting(false); }
  };
  const remove = async (linkId: string) => {
    await apiFetch(`${bookingLinksPath(itineraryId)}/${encodeURIComponent(linkId)}`, { method: "DELETE" });
    await refresh();
  };
  return <section aria-labelledby="linked-bookings-heading" className="flex flex-col gap-4">
    <div><h2 id="linked-bookings-heading" className="font-display text-2xl">Linked bookings</h2><p className="text-sm">Attach confirmed or completed bookings to days in this itinerary. Unlinking never cancels the booking.</p></div>
    {error && <ErrorState title="Booking links need attention" message={error} onRetry={() => void refresh()} hideBack />}
    {loading && <p role="status" className="flex items-center gap-2"><Spinner />Refreshing linked bookings…</p>}
    {!loading && links.length === 0 && !error && <EmptyState headingLevel={3} title="No linked bookings" message="Confirmed or completed flight bookings and hotel reservations can be linked below." />}
    {links.length > 0 && <ul aria-label="Linked bookings" className="grid gap-4 sm:grid-cols-2">{links.map(link => <LinkedBooking key={link.id} link={link} onRemove={() => remove(link.id)} />)}</ul>}
    {totalPages > 1 && <div className="flex flex-col gap-2"><p className="text-sm">Page {page} of {totalPages} · {total} linked bookings</p><Pagination page={page} totalPages={totalPages} onPageChange={next => void refresh(next)} disabled={loading} label="Linked booking pages" /></div>}
    <div className="rounded-base border-2 border-border bg-secondary-background p-4"><h3 className="font-display text-xl">Link an existing booking</h3><div className="mt-4 grid gap-4 sm:grid-cols-2">
      <FormField name="bookingType" label="Booking type">{props => <select {...props} className="h-10 rounded-base border-2 border-border bg-background px-3" value={type} onChange={event => { setType(event.target.value as "flight" | "hotel"); setLoadingChoices(true); setChoices([]); setSelected(""); setSelectedChoice(null); setDayIds([]); }}><option value="flight">Flight booking</option><option value="hotel">Hotel reservation</option></select>}</FormField>
      <FormField name="bookingId" label="Eligible booking">{props => <select {...props} className="h-10 rounded-base border-2 border-border bg-background px-3" value={selected} disabled={loadingChoices || submitting} onChange={event => { const value = event.target.value; const choice = choices.find(item => item.booking.id === value) ?? null; setSelected(value); setSelectedChoice(choice); setDayIds(choice ? matchingDays(choice.type, choice.booking, days) : []); }}><option value="">{loadingChoices ? "Loading bookings…" : "Select a booking"}</option>{choices.map(choice => <option key={choice.booking.id} value={choice.booking.id}>{choice.type === "flight" ? `${choice.booking.bookingReference ?? choice.booking.id} · ${choice.booking.status}` : `${choice.booking.hotel.name ?? "Hotel reservation"} · ${choice.booking.status}`}</option>)}</select>}</FormField>
    </div>{selectedChoice && <fieldset className="mt-4"><legend className="font-heading">Itinerary days</legend><div className="mt-2 grid gap-2 sm:grid-cols-3">{days.map(day => <label key={day.id} className="flex items-center gap-2 text-sm"><input type="checkbox" checked={dayIds.includes(day.id)} onChange={event => setDayIds(current => event.target.checked ? [...current, day.id] : current.filter(id => id !== day.id))} />Day {day.dayNumber} · {day.cityId}</label>)}</div></fieldset>}<Button type="button" className="mt-4" disabled={submitting || loadingChoices || !selectedChoice || dayIds.length === 0} onClick={() => void submit()}>{submitting && <Spinner />}Link booking</Button></div>
  </section>;
}

function LinkedBooking({ link, onRemove }: { link: ItineraryBookingLink; onRemove: () => Promise<void> }) {
  return <li className="flex flex-col gap-3 rounded-base border-2 border-border bg-background p-4"><div className="flex flex-wrap items-start justify-between gap-2"><div><p className="font-heading">{link.bookingType === "flight" ? "Flight booking" : "Hotel reservation"}</p><p className="text-sm">{link.bookingReference ?? link.bookingId}</p></div><span className="rounded-base border-2 border-border px-2 py-1 text-xs">{link.bookingStatus ?? link.state}</span></div><p className="text-sm">{link.state === "ACTIVE" ? "Active link" : link.reason ?? link.state}</p>{link.bookingAmount !== null && link.currency && <p className="font-heading">{formatMoney(link.bookingAmount, link.currency)}</p>}<p className="text-sm">Days: {link.dayIds.length ? link.dayIds.length : "none"}</p><ConfirmDialog trigger={<Button type="button" variant="secondary" size="sm">Unlink</Button>} title="Unlink this booking?" description="This removes only the itinerary association. It does not cancel or delete the booking." confirmLabel="Unlink booking" pendingLabel="Unlinking…" onConfirm={onRemove} /></li>;
}
