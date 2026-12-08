import { render, screen, within } from "@testing-library/react";

import { ApiError } from "@/lib/api";
import { serverFetch } from "@/lib/api/server";

import ReportsPage from "./page";

jest.mock("@/lib/api/server", () => ({ serverFetch: jest.fn() }));
jest.mock("@/components/auth", () => ({ SessionRecovery: () => <p>session recovery</p> }));
jest.mock("next/navigation", () => ({ useRouter: () => ({ refresh: jest.fn() }) }));
jest.mock("@/components/feedback", () => {
  const actual = jest.requireActual("@/components/feedback");
  return { ...actual, useToast: () => ({ success: jest.fn(), info: jest.fn(), error: jest.fn() }) };
});

const mockServerFetch = serverFetch as jest.MockedFunction<typeof serverFetch>;

const COMMENT = {
  id: "r1",
  contentType: "comment",
  contentId: "c1",
  reason: "Spam link",
  status: "open",
  createdAt: "2026-12-05T12:22:00.000Z",
  reporter: { id: "u1", name: "Sara Ali" },
  contentPreview: "Buy cheap followers here",
  parentId: "p1",
};
const DELETED_POST = {
  id: "r2",
  contentType: "post",
  contentId: "p2",
  reason: "Offensive",
  status: "open",
  createdAt: "2026-12-06T08:05:00.000Z",
  reporter: { id: "u2", name: "Deleted user" },
  contentPreview: null,
  parentId: null,
};
const PAGE = (items: object[], extra: object = {}) => ({
  items,
  total: items.length,
  page: 1,
  pageSize: 10,
  totalPages: 1,
  ...extra,
});

async function renderPage(search: Record<string, string> = {}) {
  render(await ReportsPage({ searchParams: Promise.resolve(search) }));
}

beforeEach(() => mockServerFetch.mockReset());

describe("/admin/system/reports page (GEN-10)", () => {
  it("lists each open report: type, content, reason, reporter, date and a link to the content", async () => {
    mockServerFetch.mockResolvedValue(PAGE([COMMENT, DELETED_POST]));
    await renderPage();

    expect(mockServerFetch).toHaveBeenCalledWith("/admin/reports?page=1");
    expect(screen.getByText("2 open reports")).toBeInTheDocument();
    const [comment, post] = within(screen.getByRole("list", { name: "Open reports" })).getAllByRole("listitem");

    expect(within(comment).getByText("Comment")).toBeInTheDocument();
    expect(within(comment).getByRole("heading", { name: "Buy cheap followers here" })).toBeInTheDocument();
    expect(within(comment).getByText("Spam link")).toBeInTheDocument();
    expect(within(comment).getByText("Sara Ali")).toBeInTheDocument();
    expect(within(comment).getByText("5 Dec 2026, 12:22 UTC")).toHaveAttribute("datetime", COMMENT.createdAt);
    expect(within(comment).getByRole("link", { name: "Open the post" })).toHaveAttribute("href", "/blog/p1");
    expect(within(comment).getByRole("button", { name: "Dismiss" })).toBeInTheDocument();
    expect(within(comment).getByRole("button", { name: "Hide comment" })).toBeInTheDocument();
    expect(within(comment).getByRole("button", { name: "Delete comment" })).toBeInTheDocument();

    expect(within(post).getByText("This content was already deleted")).toBeInTheDocument();
    expect(within(post).queryByRole("link")).toBeNull();
    expect(within(post).getAllByRole("button").map((b) => b.textContent)).toEqual(["Dismiss"]);
  });

  it("asks for the page in the URL and shows the page links (GEN-05)", async () => {
    mockServerFetch.mockResolvedValue(PAGE([COMMENT], { page: 2, total: 11, totalPages: 2 }));
    await renderPage({ page: "2" });

    expect(mockServerFetch).toHaveBeenCalledWith("/admin/reports?page=2");
    expect(screen.getByText("11 open reports")).toBeInTheDocument();
    const pages = screen.getByRole("navigation", { name: "Report pages" });
    expect(within(pages).getByRole("link", { name: /1/ })).toHaveAttribute("href", "/admin/system/reports");
  });

  it("shows an empty state when there are no open reports (GEN-04)", async () => {
    mockServerFetch.mockResolvedValue(PAGE([]));
    await renderPage();
    expect(screen.getByText("No open reports")).toBeInTheDocument();
  });

  it("offers the first page when a later page is empty", async () => {
    mockServerFetch.mockResolvedValue(PAGE([], { page: 3, total: 4, totalPages: 1 }));
    await renderPage({ page: "3" });
    expect(screen.getByText("No reports on this page")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Go to the first page" })).toHaveAttribute("href", "/admin/system/reports");
  });

  it("shows the error with a retry link, and session recovery on 401", async () => {
    mockServerFetch.mockRejectedValue(new ApiError(500, "Could not load the reports"));
    await renderPage({ page: "2" });
    expect(screen.getByText("We couldn't load the reports")).toBeInTheDocument();
    expect(screen.getByText("Could not load the reports")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Try again" })).toHaveAttribute("href", "/admin/system/reports?page=2");

    mockServerFetch.mockRejectedValue(new ApiError(401, "Not authenticated"));
    await renderPage();
    expect(screen.getByText("session recovery")).toBeInTheDocument();
  });
});
