import { fireEvent, render, screen } from "@testing-library/react";

import { useCurrentUser } from "@/components/auth";
import { ToastProvider } from "@/components/feedback";
import { NotificationBell } from "@/components/layout/notification-bell";
import { ApiError, apiFetch } from "@/lib/api";

import { NotificationsList, type NotificationsPage } from "./notifications-list";

// GEN-01: the navbar bell and the notifications page show the same unread count. The bug was
// that "Mark as read" lowered the count on the page but the bell kept the old number until a reload.
jest.mock("next/navigation", () => ({ usePathname: () => "/notifications", useRouter: () => ({ refresh: jest.fn() }) }));
jest.mock("@/components/auth", () => ({ useCurrentUser: jest.fn() }));
jest.mock("@/lib/api", () => {
  const actual = jest.requireActual("@/lib/api");
  return { ...actual, apiFetch: jest.fn() };
});
const mockFetch = apiFetch as jest.MockedFunction<typeof apiFetch>;
const user = { id: "u1", firstName: "Kenzy", lastName: "E", email: "k@test.com", role: "user" as const, providerId: null, providerType: null, emailVerified: true, mustChangePassword: false };

const PAGE: NotificationsPage = {
  data: [
    { _id: "n1", type: "BOOKING_CONFIRMED", title: "Booking confirmed", message: "Your booking is confirmed.", isRead: false, createdAt: "2026-11-30T10:00:00.000Z" },
    { _id: "n2", type: "REFUND_PROCESSED", title: "Refund sent", message: "USD 50.00 was refunded.", isRead: false, createdAt: "2026-11-29T10:00:00.000Z" },
  ],
  total: 2,
  unreadCount: 2,
  page: 1,
  limit: 10,
  totalPages: 1,
};

// a small fake backend: the unread count goes down when notifications are marked as read
let unread = 2;
beforeEach(() => {
  unread = 2;
  mockFetch.mockReset();
  jest.mocked(useCurrentUser).mockReturnValue({ user, status: "authenticated", reload: jest.fn(), logout: jest.fn(), expire: jest.fn() });
  mockFetch.mockImplementation(async (path: string, init?: unknown) => {
    const method = (init as { method?: string } | undefined)?.method;
    if (path === "/notifications/unread-count") return { unreadCount: unread } as never;
    if (method === "PATCH" && path === "/notifications/read-all") {
      unread = 0;
      return {} as never;
    }
    if (method === "PATCH" && path.endsWith("/read")) {
      unread -= 1;
      return {} as never;
    }
    throw new Error(`unexpected ${method ?? "GET"} ${path}`);
  });
});

function renderShell() {
  render(
    <ToastProvider>
      <NotificationBell />
      <NotificationsList initial={PAGE} />
    </ToastProvider>,
  );
}

describe("navbar bell follows the notifications page (GEN-01)", () => {
  it("GEN-01: after 'Mark as read' the bell goes down without a page reload", async () => {
    renderShell();
    expect(await screen.findByRole("link", { name: "Notifications (2 unread)" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: 'Mark "Booking confirmed" as read' }));
    expect(await screen.findByRole("link", { name: "Notifications (1 unread)" })).toBeInTheDocument();
  });

  it("GEN-01: after 'Mark all as read' the bell shows 0", async () => {
    renderShell();
    expect(await screen.findByRole("link", { name: "Notifications (2 unread)" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Mark all as read" }));
    expect(await screen.findByRole("link", { name: "Notifications (0 unread)" })).toBeInTheDocument();
  });

  it("GEN-16: when 'Mark as read' fails, the bell keeps its count", async () => {
    renderShell();
    expect(await screen.findByRole("link", { name: "Notifications (2 unread)" })).toBeInTheDocument();
    const base = mockFetch.getMockImplementation()!;
    mockFetch.mockImplementation(async (path: string, init?: unknown) => {
      if ((init as { method?: string } | undefined)?.method === "PATCH") throw new ApiError(404, "Notification not found");
      return base(path, init as never);
    });
    fireEvent.click(screen.getByRole("button", { name: 'Mark "Booking confirmed" as read' }));
    expect(await screen.findByText("Notification not found")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Notifications (2 unread)" })).toBeInTheDocument();
    expect(mockFetch.mock.calls.filter(([path]) => path === "/notifications/unread-count")).toHaveLength(1);
  });
});
