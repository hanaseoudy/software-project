"use client";

// GEN-01: my in-app notifications (newest first, as the backend sorts them), the unread
// count, "Mark as read" on each unread one and "Mark all as read".
//   PATCH /api/notifications/:id/read      one of mine (the backend checks ownership)
//   PATCH /api/notifications/read-all      all of mine
//   GET   /api/notifications/unread-count  the count, reloaded after each change
// GEN-05: one page of 10 comes from the server page; the shared Pagination links to ?page=.

import { useRouter } from "next/navigation";
import { useState } from "react";

import { Spinner, useToast } from "@/components/feedback";
import { announceUnreadCountChanged } from "@/components/layout/unread-count-events";
import { Pagination, pageHref } from "@/components/pagination";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { apiFetch } from "@/lib/api";
import { cn } from "@/lib/utils";

/** One notification as GET /api/notifications returns it. */
export interface NotificationItem {
  _id: string;
  type: string;
  title: string;
  message: string;
  isRead: boolean;
  readAt?: string | null;
  createdAt: string;
}

/** GET /api/notifications?page= */
export interface NotificationsPage {
  data: NotificationItem[];
  total: number;
  unreadCount: number;
  page: number;
  limit: number;
  totalPages: number;
}

// The backend's NotificationType values (GEN-01 events).
const TYPE_LABELS: Record<string, string> = {
  BOOKING_CONFIRMED: "Booking confirmed",
  BOOKING_CANCELLED: "Booking cancelled",
  BOOKING_CHANGED: "Booking changed",
  REFUND_PROCESSED: "Refund",
  FLIGHT_SCHEDULE_CHANGED: "Flight schedule change",
  ACCOUNT_SUSPENDED: "Account suspended",
  ACCOUNT_REACTIVATED: "Account reactivated",
  PROVIDER_SUSPENDED: "Provider suspended",
  PROVIDER_REACTIVATED: "Provider reactivated",
};

export function typeLabel(type: string): string {
  return TYPE_LABELS[type] ?? "Notification";
}

/** The time in the viewer's own time zone, e.g. "30 Nov 2026, 14:05". */
export function formatNotificationTime(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? ""
    : date.toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" });
}

function unreadText(count: number): string {
  if (count === 0) return "You have no unread notifications.";
  return `You have ${count} unread ${count === 1 ? "notification" : "notifications"}.`;
}

export function NotificationsList({ initial }: { initial: NotificationsPage }) {
  const router = useRouter();
  const toast = useToast();
  const [items, setItems] = useState(initial.data);
  const [unreadCount, setUnreadCount] = useState(initial.unreadCount);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [markingAll, setMarkingAll] = useState(false);

  async function reloadCount() {
    try {
      const { unreadCount: count } = await apiFetch<{ unreadCount: number }>("/notifications/unread-count");
      setUnreadCount(count);
    } catch {
      // keep the count we already show; the list itself is up to date
    }
  }

  async function markOne(id: string) {
    setBusyId(id);
    try {
      await apiFetch(`/notifications/${encodeURIComponent(id)}/read`, { method: "PATCH" });
      setItems((list) => list.map((n) => (n._id === id ? { ...n, isRead: true } : n)));
      setUnreadCount((count) => Math.max(0, count - 1));
      await reloadCount();
      announceUnreadCountChanged(); // the navbar bell shows the new count too
      router.refresh();
    } catch (error) {
      toast.error(error);
    } finally {
      setBusyId(null);
    }
  }

  async function markAll() {
    setMarkingAll(true);
    try {
      await apiFetch("/notifications/read-all", { method: "PATCH" });
      setItems((list) => list.map((n) => ({ ...n, isRead: true })));
      setUnreadCount(0);
      toast.success("All notifications marked as read");
      await reloadCount();
      announceUnreadCountChanged(); // the navbar bell shows the new count too
      router.refresh();
    } catch (error) {
      toast.error(error);
    } finally {
      setMarkingAll(false);
    }
  }

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm font-heading" aria-live="polite">
          {unreadText(unreadCount)}
        </p>
        <Button type="button" variant="secondary" disabled={unreadCount === 0 || markingAll} onClick={markAll}>
          {markingAll ? (
            <>
              <Spinner /> Marking…
            </>
          ) : (
            "Mark all as read"
          )}
        </Button>
      </div>

      <ul aria-label="Notifications" className="flex flex-col gap-3">
        {items.map((n) => (
          <li
            key={n._id}
            className={cn(
              "flex flex-col gap-3 rounded-base border-2 border-border p-4 text-foreground sm:flex-row sm:items-start sm:justify-between",
              n.isRead ? "bg-background" : "bg-secondary-background shadow-shadow",
            )}
          >
            <div className="flex min-w-0 flex-col gap-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-heading uppercase tracking-wide">{typeLabel(n.type)}</span>
                {!n.isRead && <Badge className="bg-mustard font-heading">Unread</Badge>}
              </div>
              <h2 className="font-display text-lg [overflow-wrap:anywhere]">{n.title}</h2>
              <p className="text-sm [overflow-wrap:anywhere]">{n.message}</p>
              <time dateTime={n.createdAt} className="text-xs" suppressHydrationWarning>
                {formatNotificationTime(n.createdAt)}
              </time>
            </div>
            {!n.isRead && (
              <Button
                type="button"
                variant="neutral"
                size="sm"
                className="self-start"
                disabled={busyId === n._id || markingAll}
                onClick={() => markOne(n._id)}
                aria-label={`Mark "${n.title}" as read`}
              >
                {busyId === n._id ? <Spinner /> : null}
                Mark as read
              </Button>
            )}
          </li>
        ))}
      </ul>

      <Pagination
        page={initial.page}
        totalPages={initial.totalPages}
        getPageHref={(p) => pageHref("/notifications", null, p)}
      />
    </div>
  );
}
