"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { CityPicker, CurrencyPicker, getCities } from "@/components/reference-data";
import { ConfirmDialog } from "@/components/dialogs";
import { ErrorState, Spinner, useToast } from "@/components/feedback";
import { FormField } from "@/components/forms";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { apiFetch, isApiError, type ApiFetchInit, type FieldErrors } from "@/lib/api";
import { formatMoney } from "@/lib/format";
import { categories, dateLabel, modes, path, transportsUrl, type Category, type Day, type Mode, type Page, type Summary, type Transport } from "./budget-data";

type Initial = { days: Day[]; summary: Summary; transports: Page<Transport> };
type CityName = (cityId: string) => string;

/** Shows reference-data city names; falls back to the stored id until (or if) the list loads. */
function useCityName(): CityName {
  const [names, setNames] = useState<Map<string, string>>(() => new Map());
  useEffect(() => {
    let active = true;
    getCities().then(cities => { if (active) setNames(new Map(cities.flatMap(city => [[city.cityId, city.name], [city.id, city.name]] as Array<[string, string]>))); }).catch(() => undefined);
    return () => { active = false; };
  }, []);
  return cityId => names.get(cityId) ?? cityId;
}
const labels: Record<Category, string> = { FOOD: "Food", ACCOMMODATION: "Accommodation", IN_CITY_TRANSPORT: "In-city transport", ACTIVITIES: "Activities", INTERCITY_TRANSPORT: "Intercity transport" };

function Money({ amount, currency }: { amount: number; currency: string }) { return <span>{formatMoney(amount, currency)}</span>; }

export function BudgetPage({ itineraryId, initial }: { itineraryId: string; initial: Initial }) {
  const [data, setData] = useState(initial);
  const [pending, setPending] = useState(false);
  const [stale, setStale] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const lock = useRef(false);
  const mounted = useRef(true);
  const transportPage = useRef(initial.transports.page);
  const toast = useToast();
  const cityName = useCityName();
  useEffect(() => () => { mounted.current = false; }, []);
  const base = path(itineraryId);

  async function reload(page = transportPage.current) {
    const [days, summary, first] = await Promise.all([
      apiFetch<Day[]>(`${base}/days`),
      apiFetch<Summary>(`${base}/budget-summary?convert=preferred`),
      apiFetch<Page<Transport>>(transportsUrl(itineraryId, page)),
    ]);
    // Deleting the last entry of the last page leaves it empty: show the new last page instead.
    const transports = first.items.length === 0 && page > 1 && first.totalPages > 0
      ? await apiFetch<Page<Transport>>(transportsUrl(itineraryId, first.totalPages))
      : first;
    transportPage.current = transports.page;
    if (mounted.current) { setData({ days, summary, transports }); setStale(false); }
  }
  function goToTransportPage(page: number) {
    if (lock.current) return;
    lock.current = true; setPending(true); setError(null);
    void reload(page)
      .catch(cause => { if (mounted.current) setError(isApiError(cause) ? cause.message : "That page could not be loaded. Try again."); })
      .finally(() => { lock.current = false; if (mounted.current) setPending(false); });
  }
  async function mutate(url: string, init: ApiFetchInit, message: string) {
    if (lock.current || stale) return;
    lock.current = true; setPending(true); setError(null);
    try { await apiFetch(url, init); await reload(); if (mounted.current) toast.success(message); }
    catch (cause) {
      try { await reload(); } catch { if (mounted.current) setStale(true); }
      if (mounted.current) setError(isApiError(cause) ? cause.message : "The change could not be completed. Refresh and try again.");
      throw cause;
    } finally { lock.current = false; if (mounted.current) setPending(false); }
  }
  if (stale) return <main className="mx-auto w-full max-w-5xl px-4 py-10"><ErrorState title="Refresh the budget before continuing" message={error ?? "The displayed totals may be out of date."} onRetry={() => { setPending(true); void reload().catch(() => setStale(true)).finally(() => setPending(false)); }} hideBack /></main>;
  const converted = data.summary.converted;
  const native = data.summary.totals;
  return <main className="mx-auto flex w-full max-w-6xl flex-col gap-8 px-4 py-10 sm:px-6" aria-busy={pending || undefined}>
    <header className="flex flex-col gap-3"><Link href={base} className="text-sm underline">← Back to itinerary</Link><p className="text-sm font-heading uppercase tracking-widest">Budget</p><h1 className="font-display text-3xl sm:text-4xl">Itinerary budget</h1><p>All native currencies remain distinct. The converted view is supplied by the backend using your preferred currency.</p></header>
    {pending && <p role="status" className="flex items-center gap-2"><Spinner />Saving and refreshing authoritative totals...</p>}
    {error && <div role="alert" className="rounded-base border-2 border-border p-4"><p>{error}</p><Button className="mt-3" variant="secondary" type="button" onClick={() => { setPending(true); void reload().catch(() => setStale(true)).finally(() => setPending(false)); }}>Retry refresh</Button></div>}
    {converted ? <section className="rounded-base border-2 border-border bg-secondary-background p-5 shadow-shadow" aria-labelledby="preferred-total"><p className="text-sm">Preferred currency total</p><h2 id="preferred-total" className="font-display text-3xl"><Money amount={converted.total} currency={converted.currency} /></h2><p className="mt-2 text-sm">Rate status: <strong>{converted.exchangeRates.status.replace("_", " ")}</strong>{converted.exchangeRates.rateDate ? ` · rate date ${dateLabel(converted.exchangeRates.rateDate)}` : ""}{converted.exchangeRates.provider ? ` · ${converted.exchangeRates.provider}` : ""}</p><CategoryTotals totals={converted.byCategory} currency={converted.currency} /></section> : <ErrorState title="Preferred-currency totals are unavailable" message="The exchange-rate provider did not return the required rates. No converted total is shown." onRetry={() => { setPending(true); void reload().catch(() => setStale(true)).finally(() => setPending(false)); }} hideBack />}
    <section aria-labelledby="native-title"><h2 id="native-title" className="font-display text-2xl">Native totals</h2><div className="mt-3 grid gap-4 md:grid-cols-2">{native.length ? native.map(total => <article key={total.currency} className="rounded-base border-2 border-border p-4"><h3 className="font-display text-xl"><Money amount={total.total} currency={total.currency} /></h3><CategoryTotals totals={total.byCategory} currency={total.currency} /></article>) : <p className="rounded-base border-2 border-border p-4">No budget entries yet.</p>}</div></section>
    <TransportEditor itineraryId={itineraryId} days={data.days} transports={data.transports} cityName={cityName} disabled={pending} onMutate={mutate} onPage={goToTransportPage} />
    <section aria-labelledby="days-title"><h2 id="days-title" className="font-display text-2xl">Budget by day</h2><div className="mt-3 grid gap-4 md:grid-cols-2">{converted ? converted.days.map(day => <DayCard key={day.dayId} base={base} day={day} city={cityOf(data.days, day.dayId, cityName)} currency={converted.currency} />) : data.summary.days.map(day => <article key={day.dayId} className="rounded-base border-2 border-border p-4"><DayHeading base={base} day={day} city={cityOf(data.days, day.dayId, cityName)} />{day.totals.length ? day.totals.map(total => <div key={total.currency} className="mt-2"><p className="font-heading"><Money amount={total.total} currency={total.currency} /></p><CategoryTotals totals={total.byCategory} currency={total.currency} /></div>) : <p className="mt-2 text-sm">No costs recorded.</p>}</article>)}</div></section>
  </main>;
}

function cityOf(days: Day[], dayId: string, cityName: CityName) { const cityId = days.find(item => item._id === dayId)?.cityId; return cityId ? cityName(cityId) : undefined; }
function CategoryTotals({ totals, currency }: { totals: Partial<Record<Category, number>>; currency: string }) { return <dl className="mt-3 grid grid-cols-1 gap-1 text-sm sm:grid-cols-2">{categories.map(category => <div key={category} className="flex justify-between gap-3"><dt>{labels[category]}</dt><dd><Money amount={totals[category] ?? 0} currency={currency} /></dd></div>)}</dl>; }
function DayHeading({ base, day, city }: { base: string; day: { dayId: string; dayNumber: number; date: string }; city?: string }) { return <><h3 className="font-display text-xl"><Link className="underline" href={`${base}/days/${encodeURIComponent(day.dayId)}`}>Day {day.dayNumber}</Link> · {dateLabel(day.date)}</h3>{city && <p className="text-sm">City: {city}</p>}</>; }
function DayCard({ base, day, city, currency }: { base: string; day: { dayId: string; dayNumber: number; date: string; total: number; byCategory: Partial<Record<Category, number>> }; city?: string; currency: string }) { return <article className="rounded-base border-2 border-border p-4"><DayHeading base={base} day={day} city={city} /><p className="mt-2 font-heading"><Money amount={day.total} currency={currency} /></p><CategoryTotals totals={day.byCategory} currency={currency} /></article>; }

function TransportEditor({ itineraryId, days, transports: page, cityName, disabled, onMutate, onPage }: { itineraryId: string; days: Day[]; transports: Page<Transport>; cityName: CityName; disabled: boolean; onMutate: (url: string, init: ApiFetchInit, message: string) => Promise<void>; onPage: (page: number) => void }) {
  const transports = page.items;
  const blank = { dayId: days[0]?._id ?? "", mode: "TRAIN" as Mode, fromCityId: "", toCityId: "", amount: "", currency: "USD" };
  const [form, setForm] = useState(blank); const [editing, setEditing] = useState<string | null>(null); const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const set = (key: keyof typeof form, value: string) => setForm(current => ({ ...current, [key]: value }));
  const submit = async (event: FormEvent) => { event.preventDefault(); setFieldErrors({}); try { await onMutate(editing ? `/transport-costs/${editing}` : `/itineraries/${itineraryId}/transport-costs`, { method: editing ? "PATCH" : "POST", json: { ...form, amount: Number(form.amount) } }, editing ? "Transport updated." : "Transport added."); setForm(blank); setEditing(null); } catch (cause) { if (isApiError(cause)) setFieldErrors(cause.fieldErrors); } };
  const edit = (item: Transport) => setForm({ dayId: item.dayId, mode: item.mode, fromCityId: item.fromCityId, toCityId: item.toCityId, amount: String(item.amount), currency: item.currency });
  return <section aria-labelledby="transport-title"><div className="flex flex-wrap items-end justify-between gap-3"><div><h2 id="transport-title" className="font-display text-2xl">Intercity transport</h2><p className="text-sm">Add, edit or delete the cost of travelling between cities.</p></div></div><form onSubmit={submit} className="mt-4 grid gap-4 rounded-base border-2 border-border bg-secondary-background p-5 sm:grid-cols-2 lg:grid-cols-3"><FormField name="dayId" label="Itinerary day" errors={fieldErrors} required>{props => <select {...props} value={form.dayId} onChange={e => set("dayId", e.target.value)} className="h-10 rounded-base border-2 border-border bg-background px-3" disabled={disabled}>{days.map(day => <option key={day._id} value={day._id}>Day {day.dayNumber} · {dateLabel(day.date)}</option>)}</select>}</FormField><FormField name="mode" label="Transport mode" errors={fieldErrors} required>{props => <select {...props} value={form.mode} onChange={e => set("mode", e.target.value)} className="h-10 rounded-base border-2 border-border bg-background px-3" disabled={disabled}>{modes.map(mode => <option key={mode}>{mode}</option>)}</select>}</FormField><CityPicker label="From city" value={form.fromCityId} onChange={value => set("fromCityId", value)} error={fieldErrors.fromCityId} required disabled={disabled} /><CityPicker label="To city" value={form.toCityId} onChange={value => set("toCityId", value)} error={fieldErrors.toCityId} required disabled={disabled} /><FormField name="amount" label="Amount" errors={fieldErrors} required hint="Non-negative, up to two decimal places">{props => <Input {...props} type="number" min="0" step="0.01" value={form.amount} onChange={e => set("amount", e.target.value)} disabled={disabled} />}</FormField><CurrencyPicker label="Currency" value={form.currency} onChange={value => set("currency", value)} error={fieldErrors.currency} required disabled={disabled} /><div className="flex flex-wrap gap-3 sm:col-span-2 lg:col-span-3"><Button type="submit" disabled={disabled || !form.dayId}>{editing ? "Save transport" : "Add transport"}</Button>{editing && <Button type="button" variant="secondary" disabled={disabled} onClick={() => { setForm(blank); setEditing(null); setFieldErrors({}); }}>Cancel edit</Button>}</div></form><div className="mt-4 grid gap-3">{transports.length ? transports.map(item => <article key={item.id} className="flex flex-col gap-3 rounded-base border-2 border-border p-4 sm:flex-row sm:items-center sm:justify-between"><div><h3 className="font-heading">{item.mode} · {cityName(item.fromCityId)} → {cityName(item.toCityId)}</h3><p className="text-sm">Day {days.find(day => day._id === item.dayId)?.dayNumber ?? "?"} · <Money amount={item.amount} currency={item.currency} /></p></div><div className="flex flex-wrap gap-2"><Button type="button" variant="secondary" disabled={disabled} onClick={() => { edit(item); setEditing(item.id); }}>Edit</Button><ConfirmDialog trigger={<Button type="button" variant="neutral" disabled={disabled}>Delete</Button>} title="Delete transport cost?" description="This removes only the selected intercity transport entry." confirmLabel="Delete transport" onConfirm={() => onMutate(`/transport-costs/${item.id}`, { method: "DELETE" }, "Transport deleted.")} /></div></article>) : <p className="rounded-base border-2 border-border p-4">No intercity transport costs yet.</p>}</div>{page.totalPages > 1 && <nav aria-label="Transport pages" className="mt-4 flex flex-wrap items-center gap-3"><Button type="button" variant="secondary" disabled={disabled || page.page <= 1} onClick={() => onPage(page.page - 1)}>Previous</Button><span className="text-sm">Page {page.page} of {page.totalPages} · {page.total} costs</span><Button type="button" variant="secondary" disabled={disabled || page.page >= page.totalPages} onClick={() => onPage(page.page + 1)}>Next</Button></nav>}</section>;
}
