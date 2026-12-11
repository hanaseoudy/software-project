import type { Metadata } from "next";

import { isApiError, type FieldErrors } from "@/lib/api";
import { serverFetch } from "@/lib/api/server";

import { ExploreForm } from "./explore-form";
import { ExploreFailure, ExploreResults } from "./explore-results";
import { explorePath, pageFromParams, publicSearchPath, valuesFromParams, type ExploreParams, type ExploreResult } from "./explore-data";

// TASK-197 / ITN-21 / GEN-05 / GEN-16 / GEN-17: public dynamic SSR discovery.
export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Explore public itineraries", description: "Search public travel itineraries by destination and duration." };

export default async function ExplorePage({ searchParams }: { searchParams: Promise<ExploreParams> }) {
  const params = await searchParams;
  const values = valuesFromParams(params);
  const page = pageFromParams(params);
  let data: ExploreResult | null = null;
  let failure: unknown = null;
  try {
    data = await serverFetch<ExploreResult>(publicSearchPath(values, page));
  } catch (error) {
    failure = error;
  }
  // A 400 with field errors means a filter is invalid: show it under that filter, not as a page error.
  const fieldErrors: FieldErrors | undefined =
    isApiError(failure) && failure.status === 400 && Object.keys(failure.fieldErrors).length ? failure.fieldErrors : undefined;

  return (
    <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col gap-8 px-4 py-10 sm:px-6">
      <header className="flex flex-col gap-3">
        <p className="text-sm font-heading uppercase tracking-widest">Travel inspiration</p>
        <h1 className="text-3xl sm:text-4xl">Explore public itineraries</h1>
        <p className="max-w-2xl">Find trips shared by the community and narrow them down by destination or duration.</p>
      </header>
      <ExploreForm key={JSON.stringify(values)} values={values} errors={fieldErrors} />
      {fieldErrors ? <p role="status" className="font-heading">Fix the highlighted filters and search again.</p>
        : failure ? <ExploreFailure error={failure} href={explorePath(values, page)} /> : data && <ExploreResults data={data} values={values} />}
    </main>
  );
}
