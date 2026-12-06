// HTL-7: the tabs and the selected tab's reservations, loaded on the server with serverFetch
// (login cookie, no-store). Errors follow frontend/README.md "Errors in Server Components": no
// re-throw; 401 renders FND-2's session recovery.

import { BedDouble } from "lucide-react";
import Link from "next/link";

import { SessionRecovery } from "@/components/auth";
import { EmptyState, ErrorState } from "@/components/feedback";
import { Pagination } from "@/components/pagination";
import { buttonVariants } from "@/components/ui/button";
import { isApiError, isUnauthorized } from "@/lib/api";
import { serverFetch } from "@/lib/api/server";

import { ReservationCard } from "./reservation-card";
import { ReservationTabs } from "./reservation-tabs";
import { listHref, listPath, PANEL_ID, tabId, TABS, type MyReservationsPage, type ReservationGroup } from "./reservations-data";

const SEARCH_HREF = "/hotels";

/** The selected tab's panel (WAI-ARIA tabpanel), labelled by its tab. */
export function ReservationsPanel({ group, children }: { group: ReservationGroup; children: React.ReactNode }) {
  return (
    <div role="tabpanel" id={PANEL_ID} aria-labelledby={tabId(group)}>
      {children}
    </div>
  );
}

export async function ReservationsView({ group, page }: { group: ReservationGroup; page: number }) {
  const tab = TABS.find((t) => t.group === group) ?? TABS[0];

  let data: MyReservationsPage;
  try {
    data = await serverFetch<MyReservationsPage>(listPath(group, page));
  } catch (error) {
    if (isUnauthorized(error)) return <SessionRecovery />;
    return (
      <>
        <ReservationTabs active={group} />
        <ReservationsPanel group={group}>
          <ErrorState
            title="We couldn't load your hotel reservations"
            message={isApiError(error) ? error.message : undefined}
            backHref={listHref(group, page)}
            backLabel="Try again"
          />
        </ReservationsPanel>
      </>
    );
  }

  let content: React.ReactNode;
  if (data.items.length === 0 && data.total > 0) {
    // A page past the end (for example ?page=9) of a tab that has reservations.
    content = (
      <EmptyState
        icon={BedDouble}
        title="There are no reservations on this page"
        message={`This tab has ${data.totalPages} ${data.totalPages === 1 ? "page" : "pages"} of reservations.`}
        action={
          <Link href={listHref(group)} className={buttonVariants()}>
            Go to the first page
          </Link>
        }
      />
    );
  } else if (data.items.length === 0) {
    content = (
      <EmptyState
        icon={BedDouble}
        title={tab.emptyTitle}
        message={tab.emptyMessage}
        action={
          <Link href={SEARCH_HREF} className={buttonVariants()}>
            Search hotels
          </Link>
        }
      />
    );
  } else {
    content = (
      <div className="flex flex-col gap-4">
        <ul className="flex flex-col gap-4" aria-label={`${tab.label} hotel reservations`}>
          {data.items.map((reservation) => (
            <li key={reservation.id}>
              <ReservationCard reservation={reservation} />
            </li>
          ))}
        </ul>
        <Pagination
          page={data.page}
          totalPages={data.totalPages}
          label={`${tab.label} hotel reservation pages`}
          getPageHref={(p) => listHref(group, p)}
        />
      </div>
    );
  }

  return (
    <>
      <ReservationTabs active={group} counts={data.counts} />
      <ReservationsPanel group={group}>{content}</ReservationsPanel>
    </>
  );
}
