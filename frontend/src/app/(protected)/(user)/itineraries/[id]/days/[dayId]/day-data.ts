import { ApiError, type FieldErrors, type Paginated } from "@/lib/api";
import { SUPPORTED_CURRENCIES } from "@/components/reference-data/currencies";

export interface Day { id: string; dayNumber: number; date: string; cityId: string; notes: string }
export interface Activity { id: string; dayId: string; name: string; description: string; time?: string; cost?: number; currency?: string; images: string[] }
export const CATEGORIES = ["FOOD", "ACCOMMODATION", "IN_CITY_TRANSPORT", "ACTIVITIES"] as const;
export type Category = typeof CATEGORIES[number];
export interface Budget { id: string; dayId: string; category: Category; description?: string; amount: number; currency: string }
export interface DayData { itineraryId: string; title: string; day: Day; activities: Paginated<Activity>; budgets: Budget[]; totals: { currency: string; total: number }[] }
export type Read = <T>(path: string) => Promise<T>;
export const parentPath = (id: string) => `/itineraries/${encodeURIComponent(id)}`;
export const dayPath = (id: string, dayId: string) => `${parentPath(id)}/days/${encodeURIComponent(dayId)}`;
export const validId = (id: unknown): id is string => typeof id === "string" && /^[a-f\d]{24}$/i.test(id);
export async function readDay(read: Read, id: string, dayId: string, page: number): Promise<DayData> {
  const itinerary = await read<{ id: string; title: string; days: Day[] }>(parentPath(id));
  const day = itinerary.days.find(day => day.id === dayId);
  if (itinerary.id !== id || !day) throw new ApiError(404, "Itinerary day not found");
  const [activities, budgets, summary] = await Promise.all([
    read<Paginated<Activity>>(`${dayPath(id, dayId)}/activities?page=${page}`),
    read<Budget[]>(`${dayPath(id, dayId)}/budgets`),
    read<{ itineraryId: string; days: { dayId: string; totals: { currency: string; total: number }[] }[] }>(`${parentPath(id)}/budget-summary`),
  ]);
  if (summary.itineraryId !== id || activities.items.some(item => item.dayId !== dayId) || budgets.some(item => item.dayId !== dayId))
    throw new ApiError(409, "The day changed while loading. Refresh before continuing.");
  return { itineraryId: id, title: itinerary.title, day: { ...day, notes: day.notes ?? "" }, activities, budgets, totals: summary.days.find(item => item.dayId === dayId)?.totals ?? [] };
}

export interface EntryValues { name: string; description: string; time: string; amount: string; currency: string; category: string }
export function validateEntry(mode: "activity" | "budget", value: EntryValues): FieldErrors {
  const errors: FieldErrors = {};
  if (mode === "activity") {
    if (!value.name.trim()) errors.name = ["Enter an activity name."];
    if (!value.description.trim()) errors.description = ["Enter an activity description."];
    if (value.time && !/^([01]\d|2[0-3]):[0-5]\d$/.test(value.time)) errors.time = ["Use 24-hour HH:mm time."];
  } else if (!CATEGORIES.includes(value.category as Category)) errors.category = ["Choose a supported category."];
  if (mode === "budget" || value.amount.trim() !== "") {
    const n = Number(value.amount);
    if (!/^\d+(?:\.\d{1,2})?$/.test(value.amount.trim()) || !Number.isFinite(n) || !Number.isSafeInteger(Math.round(n * 100)))
      errors[mode === "activity" ? "cost" : "amount"] = ["Enter a non-negative amount with at most two decimal places."];
    if (!SUPPORTED_CURRENCIES.some(item => item.code === value.currency)) errors.currency = ["Choose a supported currency."];
  }
  return errors;
}
export function entryBody(mode: "activity" | "budget", value: EntryValues, editing: boolean) {
  if (mode === "budget") return { category: value.category, description: value.description.trim(), amount: Number(value.amount), currency: value.currency };
  return { name: value.name.trim(), description: value.description.trim(),
    ...(value.time ? { time: value.time } : editing ? { time: null } : {}),
    ...(value.amount.trim() !== "" ? { cost: Number(value.amount), currency: value.currency } : editing ? { cost: null } : {}),
  };
}
