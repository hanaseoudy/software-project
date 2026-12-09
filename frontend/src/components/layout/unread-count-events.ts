// GEN-01: tells the navbar bell that the unread count changed on this page (for example after
// "Mark as read" on /notifications), so it loads the count again without a page reload.

export const UNREAD_COUNT_CHANGED = "notifications:unread-count-changed";

export function announceUnreadCountChanged(): void {
  if (typeof window !== "undefined") window.dispatchEvent(new Event(UNREAD_COUNT_CHANGED));
}
