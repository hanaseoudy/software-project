import { render, screen } from "@testing-library/react";

import { ApiError } from "@/lib/api";
import { serverFetch } from "@/lib/api/server";

import NotificationsPageRoute from "./page";

jest.mock("@/lib/api/server", () => ({ serverFetch: jest.fn() }));
jest.mock("@/components/auth", () => ({ SessionRecovery: () => <p>session recovery</p> }));
jest.mock("./notifications-list", () => ({
  NotificationsList: ({ initial }: { initial: { page: number; data: unknown[] } }) => (
    <p>
      list page {initial.page} with {initial.data.length}
    </p>
  ),
}));
const mockServerFetch = serverFetch as jest.MockedFunction<typeof serverFetch>;

const ONE = { _id: "n1", type: "BOOKING_CONFIRMED", title: "Booking confirmed", message: "m", isRead: false, createdAt: "2026-11-30T10:00:00.000Z" };
const page = (over: object) => ({ data: [ONE], total: 1, unreadCount: 1, page: 1, limit: 10, totalPages: 1, ...over });

async function renderPage(query: Record<string, string> = {}) {
  render(await NotificationsPageRoute({ searchParams: Promise.resolve(query) }));
}

beforeEach(() => mockServerFetch.mockReset());

describe("/notifications page (GEN-01, GEN-04, GEN-05)", () => {
  it("GEN-01: loads my notifications on the server and shows the list", async () => {
    mockServerFetch.mockResolvedValue(page({}));
    await renderPage();
    expect(mockServerFetch).toHaveBeenCalledWith("/notifications?page=1");
    expect(screen.getByRole("heading", { name: "Notifications" })).toBeInTheDocument();
    expect(screen.getByText("list page 1 with 1")).toBeInTheDocument();
  });

  it("GEN-05: asks the backend for the page in ?page=, and page 1 for an invalid value", async () => {
    mockServerFetch.mockResolvedValue(page({ page: 2, total: 11, totalPages: 2 }));
    await renderPage({ page: "2" });
    expect(mockServerFetch).toHaveBeenCalledWith("/notifications?page=2");

    mockServerFetch.mockClear();
    await renderPage({ page: "abc" });
    expect(mockServerFetch).toHaveBeenCalledWith("/notifications?page=1");
  });

  it("GEN-04: shows a friendly empty state when there are no notifications", async () => {
    mockServerFetch.mockResolvedValue(page({ data: [], total: 0, unreadCount: 0, totalPages: 0 }));
    await renderPage();
    expect(screen.getByRole("heading", { name: "No notifications yet" })).toBeInTheDocument();
    expect(screen.queryByText(/list page/)).not.toBeInTheDocument();
  });

  it("GEN-05: a page past the last one offers the first page", async () => {
    mockServerFetch.mockResolvedValue(page({ data: [], total: 3, page: 5, totalPages: 1 }));
    await renderPage({ page: "5" });
    expect(screen.getByRole("heading", { name: "This page is empty" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Go to the first page" })).toHaveAttribute("href", "/notifications");
  });

  it("ACC-04: an expired session (401) renders the session recovery instead of re-throwing", async () => {
    mockServerFetch.mockRejectedValue(new ApiError(401, "Please log in to continue."));
    await expect(renderPage()).resolves.toBeUndefined();
    expect(screen.getByText("session recovery")).toBeInTheDocument();
  });

  it("GEN-16: a failed request shows the message and a way to try again", async () => {
    mockServerFetch.mockRejectedValue(new ApiError(500, "Something went wrong on our side. Please try again later."));
    await renderPage({ page: "2" });
    expect(screen.getByRole("alert")).toHaveTextContent("Something went wrong on our side. Please try again later.");
    expect(screen.getByRole("link", { name: /Try again/ })).toHaveAttribute("href", "/notifications?page=2");
  });
});
