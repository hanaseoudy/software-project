import { Building2 } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { SessionRecovery } from "@/components/auth";
import { EmptyState, ErrorState } from "@/components/feedback";
import { buttonVariants } from "@/components/ui/button";
import { isApiError, isUnauthorized, type Paginated } from "@/lib/api";
import { serverFetch } from "@/lib/api/server";

import { CreateModeratorForm, type ProviderOption } from "./create-moderator-form";

// ACC-8 (ACC-13): /admin/system/moderators/new, admins only (the admin/system layout's
// RouteGuard; the backend checks the role too). PDF §9 admin dashboards: Dynamic SSR + a client
// form. The provider picker needs every airline and hotel, so the page reads all pages of the
// admin lists GET /api/airlines and GET /api/hotels (10 per page, GEN-05, sorted by name).
// ApiError is never re-thrown (frontend/README.md).
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Create a moderator",
};

/** Safety limit: 50 pages = 500 providers of each type. */
const MAX_PAGES = 50;

interface AirlineItem {
  id: string;
  name: string;
  code: string;
  isActive: boolean;
}

interface HotelItem {
  id: string;
  name: string;
  isActive: boolean;
}

async function fetchAll<T>(path: string): Promise<T[]> {
  const items: T[] = [];
  for (let page = 1; page <= MAX_PAGES; page++) {
    const data = await serverFetch<Paginated<T>>(`${path}?page=${page}`);
    items.push(...data.items);
    if (page >= data.totalPages) break;
  }
  return items;
}

export default async function CreateModeratorPage() {
  let airlines: ProviderOption[];
  let hotels: ProviderOption[];
  try {
    const [airlineItems, hotelItems] = await Promise.all([
      fetchAll<AirlineItem>("/airlines"),
      fetchAll<HotelItem>("/hotels"),
    ]);
    airlines = airlineItems.map((a) => ({ id: a.id, name: `${a.name} (${a.code})`, isActive: a.isActive }));
    hotels = hotelItems.map((h) => ({ id: h.id, name: h.name, isActive: h.isActive }));
  } catch (error) {
    if (isUnauthorized(error)) return <SessionRecovery />;
    return (
      <Shell>
        <ErrorState
          title="We couldn't load the airlines and hotels"
          message={isApiError(error) ? error.message : "Something went wrong. Please try again."}
          backHref="/admin/system/moderators/new"
          backLabel="Try again"
        />
      </Shell>
    );
  }

  if (airlines.length === 0 && hotels.length === 0) {
    return (
      <Shell>
        <EmptyState
          icon={Building2}
          title="No airlines or hotels yet"
          message="Every moderator is linked to one airline or hotel. Create one first."
          action={
            <div className="flex flex-wrap justify-center gap-3">
              <Link href="/admin/system/airlines/new" className={buttonVariants({ variant: "secondary" })}>
                Create an airline
              </Link>
              <Link href="/admin/system/hotels/new" className={buttonVariants({ variant: "secondary" })}>
                Create a hotel
              </Link>
            </div>
          }
        />
      </Shell>
    );
  }

  return (
    <Shell>
      <CreateModeratorForm airlines={airlines} hotels={hotels} />
    </Shell>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <main className="mx-auto flex w-full max-w-xl flex-1 flex-col gap-6 px-4 py-10">
      <header className="flex flex-col gap-2">
        <Link href="/admin/system" className="w-fit text-sm font-heading underline underline-offset-2">
          ← Admin home
        </Link>
        <h1 className="text-3xl sm:text-4xl">Create a moderator</h1>
        <p>Add a hotel or airline moderator account, linked to exactly one hotel or airline.</p>
      </header>
      {children}
    </main>
  );
}
