import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";

import { ToastProvider } from "@/components/feedback";
import { ApiError, apiFetch } from "@/lib/api";

import { formatNotificationTime, NotificationsList, typeLabel, type NotificationsPage } from "./notifications-list";

const refresh = jest.fn();
jest.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));
jest.mock("@/lib/api", () => {
  const actual = jest.requireActual("@/lib/api");
  return { ...actual, apiFetch: jest.fn() };
});
const mockFetch = apiFetch as jest.MockedFunction<typeof apiFetch>;

const PAGE: NotificationsPage = {
  data: [
    { _id: "n1", type: "BOOKING_CONFIRMED", title: "Booking confirmed", message: "Your booking FLT-1 is confirmed.", isRead: false, createdAt: "2026-11-30T10:00:00.000Z" },
    { _id: "n2", type: "FLIGHT_SCHEDULE_CHANGED", title: "Flight time changed", message: "MS 777 now leaves at 11:00.", isRead: false, createdAt: "2026-11-29T10:00:00.000Z" },
    { _id: "n3", type: "REFUND_PROCESSED", title: "Refund sent", message: "USD 50.00 was refunded.", isRead: true, createdAt: "2026-11-28T10:00:00.000Z" },
  ],
  total: 3,
  unreadCount: 2,
  page: 1,
  limit: 10,
  totalPages: 1,
};
let unreadAfter = 1;

beforeEach(() => {
  refresh.mockReset();
  mockFetch.mockReset();
  unreadAfter = 1;
  mockFetch.mockImplementation(async (path: string) => {
    if (path === "/notifications/unread-count") return { unreadCount: unreadAfter };
    if (path.endsWith("/read") || path === "/notifications/read-all") return {};
    throw new Error(`unexpected ${path}`);
  });
});

function renderList(page: NotificationsPage = PAGE) {
  render(
    <ToastProvider>
      <NotificationsList initial={page} />
    </ToastProvider>,
  );
}

const rows = () => within(screen.getByRole("list", { name: "Notifications" })).getAllByRole("listitem");

describe("notification helpers (GEN-01)", () => {
  it("names every GEN-01 notification type", () => {
    expect(typeLabel("BOOKING_CONFIRMED")).toBe("Booking confirmed");
    expect(typeLabel("BOOKING_CANCELLED")).toBe("Booking cancelled");
    expect(typeLabel("REFUND_PROCESSED")).toBe("Refund");
    expect(typeLabel("FLIGHT_SCHEDULE_CHANGED")).toBe("Flight schedule change");
    expect(typeLabel("ACCOUNT_SUSPENDED")).toBe("Account suspended");
    expect(typeLabel("PROVIDER_SUSPENDED")).toBe("Provider suspended");
    expect(typeLabel("SOMETHING_NEW")).toBe("Notification");
  });

  it("formats the time and ignores an invalid date", () => {
    expect(formatNotificationTime("2026-11-30T10:00:00.000Z")).toMatch(/30 Nov 2026/);
    expect(formatNotificationTime("nope")).toBe("");
  });
});

describe("NotificationsList (GEN-01)", () => {
  it("GEN-01: shows the notifications in the order the backend sends (newest first) with the unread count", () => {
    renderList();
    expect(rows().map((r) => within(r).getByRole("heading").textContent)).toEqual([
      "Booking confirmed",
      "Flight time changed",
      "Refund sent",
    ]);
    expect(screen.getByText("You have 2 unread notifications.")).toBeInTheDocument();
    expect(within(rows()[0]).getByText("Unread")).toBeInTheDocument();
    expect(within(rows()[1]).getByText("Flight schedule change")).toBeInTheDocument();
    expect(within(rows()[2]).queryByText("Unread")).not.toBeInTheDocument();
    expect(within(rows()[2]).queryByRole("button")).not.toBeInTheDocument();
  });

  it("GEN-01: marks one notification as read and reloads the unread count", async () => {
    renderList();
    fireEvent.click(screen.getByRole("button", { name: 'Mark "Booking confirmed" as read' }));

    await waitFor(() => expect(screen.getByText("You have 1 unread notification.")).toBeInTheDocument());
    expect(mockFetch).toHaveBeenCalledWith("/notifications/n1/read", { method: "PATCH" });
    expect(mockFetch).toHaveBeenCalledWith("/notifications/unread-count");
    expect(within(rows()[0]).queryByText("Unread")).not.toBeInTheDocument();
    expect(within(rows()[0]).queryByRole("button")).not.toBeInTheDocument();
    expect(refresh).toHaveBeenCalled();
  });

  it("GEN-01: marks all notifications as read", async () => {
    unreadAfter = 0;
    renderList();
    fireEvent.click(screen.getByRole("button", { name: "Mark all as read" }));

    await waitFor(() => expect(screen.getByText("You have no unread notifications.")).toBeInTheDocument());
    expect(mockFetch).toHaveBeenCalledWith("/notifications/read-all", { method: "PATCH" });
    expect(screen.queryByText("Unread")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Mark all as read" })).toBeDisabled();
    expect(await screen.findByText("All notifications marked as read")).toBeInTheDocument();
  });

  it("GEN-01: 'Mark all as read' is disabled when nothing is unread", () => {
    renderList({ ...PAGE, unreadCount: 0, data: PAGE.data.map((n) => ({ ...n, isRead: true })) });
    expect(screen.getByRole("button", { name: "Mark all as read" })).toBeDisabled();
    expect(screen.getByText("You have no unread notifications.")).toBeInTheDocument();
  });

  it("GEN-16: a failed 'mark as read' shows the backend message and keeps the notification unread", async () => {
    mockFetch.mockImplementation(async () => {
      throw new ApiError(404, "Notification not found");
    });
    renderList();
    fireEvent.click(screen.getByRole("button", { name: 'Mark "Booking confirmed" as read' }));

    expect(await screen.findByText("Notification not found")).toBeInTheDocument();
    expect(within(rows()[0]).getByText("Unread")).toBeInTheDocument();
    expect(screen.getByText("You have 2 unread notifications.")).toBeInTheDocument();
  });

  it("GEN-05: shows the shared pagination with ?page= links when there is more than one page", () => {
    renderList({ ...PAGE, total: 25, totalPages: 3 });
    expect(screen.getByRole("link", { name: /page 2/i })).toHaveAttribute("href", "/notifications?page=2");
  });

  it("GEN-05: no pagination when everything fits on one page", () => {
    renderList();
    expect(screen.queryByRole("navigation")).not.toBeInTheDocument();
  });
});
