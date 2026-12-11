"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { apiFetch, ApiError, type ApiFetchInit } from "@/lib/api";
import { ConfirmDialog } from "@/components/dialogs";
import { EmptyState, ErrorState, Spinner, useToast } from "@/components/feedback";
import { Pagination, pageHref } from "@/components/pagination";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { formatAirportDate, formatMoney } from "@/lib/format";
import { ActivityCard } from "./activity-card";
import { DayEditor } from "./day-editor";
import { EntryForm } from "./entry-form";
import { dayPath, readDay, type Activity, type DayData } from "./day-data";

export function DayWorkspace({ initial }: { initial: DayData }) {
  const [data, setData] = useState(initial), [pending, setPending] = useState(false);
  const [stale, setStale] = useState(false), [error, setError] = useState<unknown>(null);
  const [editingBudget, setEditingBudget] = useState<string | null>(null), [budgetPage, setBudgetPage] = useState(1);
  const lock = useRef(false), mounted = useRef(true);
  const activityPage = useRef(initial.activities.page);
  const toast = useToast();
  const path = dayPath(initial.itineraryId, initial.day.id);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  async function reload() {
    let fresh = await readDay(apiFetch, initial.itineraryId, initial.day.id, activityPage.current);
    // Deleting the last activity on the last page leaves that page empty: show the new last page instead.
    if (!fresh.activities.items.length && activityPage.current > 1 && fresh.activities.totalPages < activityPage.current) {
      activityPage.current = Math.max(1, fresh.activities.totalPages);
      fresh = await readDay(apiFetch, initial.itineraryId, initial.day.id, activityPage.current);
      if (mounted.current) window.history.replaceState(null, "", pageHref(path, null, activityPage.current));
    }
    if (mounted.current) { setData(fresh); setStale(false); }
  }
  async function refresh() {
    if (lock.current) return; lock.current = true; setPending(true); setError(null);
    try { await reload(); } catch (cause) { if (mounted.current) { setStale(true); setError(cause); } }
    finally { lock.current = false; if (mounted.current) setPending(false); }
  }
  async function mutate(url: string, init: ApiFetchInit, message: string) {
    if (lock.current || stale) throw new Error("Wait for the current request to finish.");
    lock.current = true; setPending(true); setError(null);
    let saved = false;
    try {
      await apiFetch(url, init); saved = true; await reload();
      if (mounted.current) toast.success(message);
    } catch (cause) {
      if (!saved) { try { await reload(); } catch { if (mounted.current) setStale(true); } }
      else if (mounted.current) setStale(true);
      if (mounted.current) setError(saved ? new ApiError(503, "Your change was saved, but refresh failed. Refresh before continuing.") : cause);
      throw cause;
    } finally { lock.current = false; if (mounted.current) setPending(false); }
  }
  if (stale) return <main className="mx-auto w-full max-w-5xl px-4 py-10">
    <ErrorState title="Refresh this day before continuing" error={error} onRetry={refresh} hideBack />
  </main>;
  const safeBudgetPage = Math.min(budgetPage, Math.max(1, Math.ceil(data.budgets.length / 10)));
  return <main className="mx-auto flex w-full max-w-5xl flex-col gap-8 px-4 py-10 sm:px-6" aria-busy={pending || undefined}>
    <header className="flex min-w-0 flex-col gap-3">
      <p className="break-words text-sm">{data.title}</p>
      <h1 className="font-display text-3xl sm:text-4xl">Day {data.day.dayNumber}</h1>
      <time dateTime={data.day.date}>{formatAirportDate(data.day.date, "UTC")}</time>
      <Button type="button" variant="secondary" disabled={pending} onClick={() => void refresh()} className="self-start">Refresh day</Button>
      <Link href={`/itineraries/${encodeURIComponent(data.itineraryId)}`} className="self-start text-sm underline">Back to itinerary overview</Link>
    </header>
    {pending && <p role="status" className="flex items-center gap-2"><Spinner />Updating your day...</p>}
    {error != null && <ErrorState error={error} onRetry={refresh} hideBack />}
    <section aria-label="Day budget totals" className="flex flex-wrap items-center gap-3"><h2 className="font-display text-xl">Day budget totals</h2>
      {data.totals.length ? data.totals.map(total => <Badge key={total.currency} variant="neutral">{formatMoney(total.total, total.currency)}</Badge>) : <p>No recorded costs.</p>}
    </section>
    <Card><CardHeader><h2 className="font-display text-2xl">City &amp; notes</h2></CardHeader><CardContent>
      <DayEditor key={JSON.stringify(data.day)} day={data.day} disabled={pending} onSave={body => mutate(path, { method: "PATCH", json: body }, "Day saved.")} />
    </CardContent></Card>
    <section aria-labelledby="activities-title" className="flex min-w-0 flex-col gap-5">
      <h2 id="activities-title" className="font-display text-2xl">Activities</h2>
      <p className="text-sm">{data.activities.total} activities. Timed activities appear first, followed by those without a time.</p>
      {!data.activities.items.length ? <EmptyState title={data.activities.total ? "No activities on this page" : "Make time for something memorable"}
        message={data.activities.total ? "Use the activity page controls to return to an earlier page." : "Add your first activity below."} /> :
        <ul aria-label="Day activities" className="flex min-w-0 flex-col gap-5">
          {data.activities.items.map(activity => <li key={activity.id} className="min-w-0">
            <ActivityCard activity={activity} disabled={pending}
              onRead={async () => {
                const fresh = await apiFetch<Activity>(`/activities/${encodeURIComponent(activity.id)}`);
                if (fresh.dayId !== data.day.id) throw new ApiError(404, "Activity not found");
                return fresh;
              }}
              onSave={body => mutate(`/activities/${encodeURIComponent(activity.id)}`, { method: "PATCH", json: body }, "Activity saved.")}
              onDelete={() => mutate(`/activities/${encodeURIComponent(activity.id)}`, { method: "DELETE" }, "Activity deleted.")}
              onUpload={file => {
                const form = new FormData(); form.append("image", file);
                return mutate(`/activities/${encodeURIComponent(activity.id)}/images`, { method: "POST", body: form }, "Image uploaded.");
              }}
              onRemove={url => mutate(`/activities/${encodeURIComponent(activity.id)}/images?url=${encodeURIComponent(url)}`, { method: "DELETE" }, "Image removed.")}
            />
          </li>)}
        </ul>}
      <Pagination page={data.activities.page} totalPages={data.activities.totalPages} label="Activity pages" getPageHref={page => pageHref(path, null, page)} />
      <Card><CardHeader><h3 className="font-display text-xl">Add an activity</h3></CardHeader><CardContent>
        <EntryForm mode="activity" disabled={pending} onSave={body => mutate(`${path}/activities`, { method: "POST", json: body }, "Activity added.")} />
      </CardContent></Card>
    </section>
    <section aria-labelledby="budgets-title" className="flex min-w-0 flex-col gap-5">
      <h2 id="budgets-title" className="font-display text-2xl">Daily budget entries</h2>
      <p className="text-sm">Amounts stay in their selected currencies. Activity costs are managed above; intercity transport is managed separately.</p>
      {!data.budgets.length ? <EmptyState title="Start planning your daily expenses" message="Add food, accommodation, in-city transport or activities below." /> :
        <ul aria-label="Daily budget entries" className="flex min-w-0 flex-col gap-4">
          {data.budgets.slice((safeBudgetPage - 1) * 10, safeBudgetPage * 10).map(entry => <li key={entry.id}>
            <Card><CardHeader><h3 className="font-display text-xl">{entry.category.replaceAll("_", " ")}</h3>
              <p>{formatMoney(entry.amount, entry.currency)}</p><p className="break-words">{entry.description || "No description."}</p>
            </CardHeader><CardContent>
              {editingBudget === entry.id ? <EntryForm mode="budget" initial={entry} disabled={pending} onCancel={() => setEditingBudget(null)}
                onSave={async body => { await mutate(`/budgets/${encodeURIComponent(entry.id)}`, { method: "PATCH", json: body }, "Budget entry saved."); if (mounted.current) setEditingBudget(null); }} /> :
                <div className="flex flex-wrap gap-3"><Button type="button" variant="secondary" disabled={pending} onClick={() => setEditingBudget(entry.id)}>Edit budget entry</Button>
                  <ConfirmDialog trigger={<Button type="button" variant="neutral" disabled={pending}>Delete budget entry</Button>} title="Delete budget entry?"
                    description="This removes the entry from your day and calculated budget totals." confirmLabel="Delete budget entry"
                    onConfirm={() => mutate(`/budgets/${encodeURIComponent(entry.id)}`, { method: "DELETE" }, "Budget entry deleted.")} />
                </div>}
            </CardContent></Card>
          </li>)}
        </ul>}
      <Pagination page={safeBudgetPage} totalPages={Math.ceil(data.budgets.length / 10)} label="Budget entry pages" onPageChange={setBudgetPage} />
      <Card><CardHeader><h3 className="font-display text-xl">Add a budget entry</h3></CardHeader><CardContent>
        <EntryForm mode="budget" disabled={pending} onSave={body => mutate(`${path}/budgets`, { method: "POST", json: body }, "Budget entry added.")} />
      </CardContent></Card>
    </section>
  </main>;
}
