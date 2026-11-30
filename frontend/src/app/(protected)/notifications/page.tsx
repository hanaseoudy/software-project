import { BellOff } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { SessionRecovery } from "@/components/auth";
import { EmptyState, ErrorState } from "@/components/feedback";
import { parsePageParam } from "@/components/pagination";
import { buttonVariants } from "@/components/ui/button";
import { isApiError, isUnauthorized } from "@/lib/api";
import { serverFetch } from "@/lib/api/server";

import { NotificationsList, type NotificationsPage } from "./notifications-list";

// GEN-01 / GEN-04 / GEN-05: /notifications for any logged-in role (the (protected)
// layout's RouteGuard; the backend only returns the caller's own notifications).
// Dynamic SSR (private, live): one page of 10 is loaded on the server for ?page=,
// the list with "Mark as read" is a client component.
// Errors follow frontend/README.md "Errors in Server Components": no re-throw.
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Notifications",
};

export default async function NotificationsPageRoute({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const page = parsePageParam((await searchParams).page);

  let result: NotificationsPage;
  try {
    result = await serverFetch<NotificationsPage>(`/notifications?page=${page}`);
  } catch (error) {
    if (isUnauthorized(error)) return <SessionRecovery />;
    return (
      <Shell>
        <ErrorState
          title="We couldn't load your notifications"
          message={isApiError(error) ? error.message : "Something went wrong. Please try again."}
          backHref={`/notifications?page=${page}`}
          backLabel="Try again"
        />
      </Shell>
    );
  }

  if (result.total === 0) {
    return (
      <Shell>
        <EmptyState
          icon={BellOff}
          title="No notifications yet"
          message="We'll tell you here about booking confirmations, cancellations and refunds, flight schedule changes and account updates."
        />
      </Shell>
    );
  }

  if (result.data.length === 0) {
    // ?page= is past the last page
    return (
      <Shell>
        <EmptyState
          title="This page is empty"
          message={`You have ${result.totalPages} ${result.totalPages === 1 ? "page" : "pages"} of notifications.`}
          action={
            <Link href="/notifications" className={buttonVariants()}>
              Go to the first page
            </Link>
          }
        />
      </Shell>
    );
  }

  return (
    <Shell>
      {/* key: a new page of results starts with fresh state */}
      <NotificationsList key={result.page} initial={result} />
    </Shell>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-6 px-4 py-10">
      <h1 className="text-3xl sm:text-4xl">Notifications</h1>
      {children}
    </main>
  );
}
