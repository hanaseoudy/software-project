import { formatAirportDate } from "@/lib/format";

export type Category = "FOOD" | "ACCOMMODATION" | "IN_CITY_TRANSPORT" | "ACTIVITIES" | "INTERCITY_TRANSPORT";
export const categories: Category[] = ["FOOD", "ACCOMMODATION", "IN_CITY_TRANSPORT", "ACTIVITIES", "INTERCITY_TRANSPORT"];
export type Totals = Record<Category, number>;
export interface BudgetCurrencyTotal { currency: string; total: number; byCategory: Totals }
export interface BudgetDay { dayId: string; dayNumber: number; date: string; totals: BudgetCurrencyTotal[] }
export interface Summary { itineraryId: string; totals: BudgetCurrencyTotal[]; days: BudgetDay[]; converted?: { currency: string; total: number; byCategory: Totals; days: Array<{ dayId: string; dayNumber: number; date: string; total: number; byCategory: Totals }>; exchangeRates: { status: "fresh" | "cached_fallback" | "not_required"; rateDate: string | null; provider: string | null } } }
export interface Day { _id: string; dayNumber: number; cityId: string; date: string }
export interface Transport { id: string; dayId: string; mode: Mode; fromCityId: string; toCityId: string; amount: number; currency: string }
export type Mode = "TRAIN" | "BUS" | "FLIGHT" | "CAR" | "FERRY" | "OTHER";
export const modes: Mode[] = ["TRAIN", "BUS", "FLIGHT", "CAR", "FERRY", "OTHER"];
export interface Page<T> { items: T[]; total: number; page: number; pageSize: number; totalPages: number }
export const path = (id: string) => `/itineraries/${encodeURIComponent(id)}`;
export const dateLabel = (date: string) => formatAirportDate(date, "UTC");
export const emptyTotals = (): Totals => ({ FOOD: 0, ACCOMMODATION: 0, IN_CITY_TRANSPORT: 0, ACTIVITIES: 0, INTERCITY_TRANSPORT: 0 });
export const transportsUrl = (id: string, page: number) => `${path(id)}/transport-costs?page=${page}`;
export async function readBudget(fetcher: <T>(url: string) => Promise<T>, id: string, transportPage = 1) {
  const base = path(id);
  const [days, summary, transports] = await Promise.all([
    fetcher<Day[]>(`${base}/days`),
    fetcher<Summary>(`${base}/budget-summary?convert=preferred`),
    fetcher<Page<Transport>>(transportsUrl(id, transportPage)),
  ]);
  return { days, summary, transports };
}
