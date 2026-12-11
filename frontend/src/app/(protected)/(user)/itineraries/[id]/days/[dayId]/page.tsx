import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { SessionRecovery } from "@/components/auth";
import { ErrorState } from "@/components/feedback";
import { parsePageParam } from "@/components/pagination";
import { isApiError, isUnauthorized } from "@/lib/api";
import { serverFetch } from "@/lib/api/server";
import { dayPath, readDay, validId } from "./day-data";
import { DayWorkspace } from "./day-workspace";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "My itinerary day" };
export default async function DayPage({ params, searchParams }: {
  params: Promise<{ id: string; dayId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { id, dayId } = await params;
  if (!validId(id) || !validId(dayId)) notFound();
  const page = parsePageParam((await searchParams).page);
  let data;
  try { data = await readDay(serverFetch, id, dayId, page); }
  catch (error) {
    if (isUnauthorized(error)) return <SessionRecovery />;
    if (isApiError(error) && [400, 403, 404].includes(error.status)) notFound();
    return <main className="mx-auto w-full max-w-5xl px-4 py-10"><ErrorState title="We couldn't load this day" message={isApiError(error) ? error.message : undefined}
      backHref={`${dayPath(id, dayId)}?page=${page}`} backLabel="Try again" /></main>;
  }
  return <DayWorkspace key={`${dayId}:${page}`} initial={data} />;
}
