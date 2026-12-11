import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { SessionRecovery } from "@/components/auth";
import { ErrorState } from "@/components/feedback";
import { isApiError, isUnauthorized } from "@/lib/api";
import { serverFetch } from "@/lib/api/server";
import { BudgetPage } from "./budget-page";
import { path, readBudget } from "./budget-data";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Itinerary budget" };
const validId = (id: unknown): id is string => typeof id === "string" && /^[a-f\d]{24}$/i.test(id);

export default async function ItineraryBudgetPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!validId(id)) notFound();
  let data;
  try {
    data = await readBudget(serverFetch, id);
  } catch (error) {
    if (isUnauthorized(error)) return <SessionRecovery />;
    if (isApiError(error) && [400, 403, 404].includes(error.status)) notFound();
    return <main className="mx-auto w-full max-w-5xl px-4 py-10"><ErrorState title="We couldn't load this budget" message={isApiError(error) ? error.message : undefined} backHref={path(id)} backLabel="Back to itinerary" /></main>;
  }
  return <BudgetPage itineraryId={id} initial={data} />;
}
