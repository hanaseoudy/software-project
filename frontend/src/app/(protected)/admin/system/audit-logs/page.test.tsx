import { fireEvent, render, screen, within } from "@testing-library/react";

import { ApiError } from "@/lib/api";
import { serverFetch } from "@/lib/api/server";

import AuditLogsPage from "./page";

jest.mock("@/lib/api/server", () => ({ serverFetch: jest.fn() }));
jest.mock("@/components/auth", () => ({ SessionRecovery: () => <p>session recovery</p> }));
const push = jest.fn();
jest.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));

const mockServerFetch = serverFetch as jest.MockedFunction<typeof serverFetch>;

const SUSPENDED = {
  id: "e1",
  actor: { id: "a1", name: "System Admin" },
  action: "ACCOUNT_SUSPENDED",
  targetType: "account",
  targetId: "6650f1c2a1b2c3d4e5f60711",
  reportId: null,
  details: { role: "user" },
  createdAt: "2026-12-05T12:22:00.000Z",
};
const HIDDEN = {
  id: "e2",
  actor: { id: "a2", name: null },
  action: "CONTENT_HIDDEN",
  targetType: "post",
  targetId: "p1",
  reportId: "r1",
  details: null,
  createdAt: "2026-12-04T09:00:00.000Z",
};
const PAGE = (items: object[], extra: object = {}) => ({ items, total: items.length, page: 1, pageSize: 10, totalPages: 1, ...extra });

async function renderPage(search: Record<string, string> = {}) {
  render(await AuditLogsPage({ searchParams: Promise.resolve(search) }));
}

beforeEach(() => {
  mockServerFetch.mockReset();
  push.mockReset();
});

describe("/admin/system/audit-logs page (GEN-07)", () => {
  it("lists who did what to which target and when, read-only", async () => {
    mockServerFetch.mockResolvedValue(PAGE([SUSPENDED, HIDDEN]));
    await renderPage();

    expect(mockServerFetch).toHaveBeenCalledWith("/admin/audit-logs?page=1");
    expect(screen.getByText("2 entries")).toBeInTheDocument();
    const [first, second] = within(screen.getByRole("list", { name: "Audit log entries" })).getAllByRole("listitem");

    expect(within(first).getByRole("heading", { name: "Account suspended" })).toBeInTheDocument();
    expect(within(first).getByText("5 Dec 2026, 12:22 UTC")).toHaveAttribute("dateTime", "2026-12-05T12:22:00.000Z");
    expect(within(first).getByText("System Admin")).toBeInTheDocument();
    expect(within(first).getByText("Account 6650f1c2a1b2c3d4e5f60711")).toBeInTheDocument();
    expect(within(first).getByText("Role: user")).toBeInTheDocument();
    expect(within(first).queryByText("From report")).toBeNull();

    expect(within(second).getByRole("heading", { name: "Content hidden" })).toBeInTheDocument();
    expect(within(second).getByText("Deleted admin account")).toBeInTheDocument();
    expect(within(second).getByText("Post p1")).toBeInTheDocument();
    expect(within(second).getByText("r1")).toBeInTheDocument();

    // read-only: the only button belongs to the filter form
    expect(screen.getAllByRole("button").map((b) => b.textContent)).toEqual(["Show entries"]);
  });

  it("sends the URL filters to the backend, fills the form and keeps them in the page links (GEN-05)", async () => {
    mockServerFetch.mockResolvedValue(PAGE([SUSPENDED], { page: 2, total: 25, totalPages: 3 }));
    await renderPage({ action: "ACCOUNT_SUSPENDED", targetType: "account", from: "2026-12-01", to: "2026-12-05", page: "2" });

    expect(mockServerFetch).toHaveBeenCalledWith(
      "/admin/audit-logs?action=ACCOUNT_SUSPENDED&targetType=account&from=2026-12-01&to=2026-12-05T23%3A59%3A59.999Z&page=2",
    );
    expect(screen.getByLabelText("Action")).toHaveValue("ACCOUNT_SUSPENDED");
    expect(screen.getByLabelText("Target")).toHaveValue("account");
    expect(screen.getByLabelText("From")).toHaveValue("2026-12-01");
    expect(screen.getByLabelText("To")).toHaveValue("2026-12-05");
    const pages = screen.getByRole("navigation", { name: "Audit log pages" });
    expect(within(pages).getByRole("link", { name: /3/ })).toHaveAttribute(
      "href",
      "/admin/system/audit-logs?action=ACCOUNT_SUSPENDED&targetType=account&from=2026-12-01&to=2026-12-05&page=3",
    );
  });

  it("applying the filters goes to page 1 with them", async () => {
    mockServerFetch.mockResolvedValue(PAGE([SUSPENDED], { page: 2, total: 25, totalPages: 3 }));
    await renderPage({ page: "2" });
    fireEvent.change(screen.getByLabelText("Action"), { target: { value: "PROVIDER_DEACTIVATED" } });
    fireEvent.change(screen.getByLabelText("Target"), { target: { value: "airline" } });
    fireEvent.click(screen.getByRole("button", { name: "Show entries" }));
    expect(push).toHaveBeenCalledWith("/admin/system/audit-logs?action=PROVIDER_DEACTIVATED&targetType=airline");
  });

  it("refuses an end date before the start date before sending", async () => {
    mockServerFetch.mockResolvedValue(PAGE([SUSPENDED]));
    await renderPage();
    fireEvent.change(screen.getByLabelText("From"), { target: { value: "2026-12-05" } });
    fireEvent.change(screen.getByLabelText("To"), { target: { value: "2026-12-01" } });
    fireEvent.click(screen.getByRole("button", { name: "Show entries" }));
    expect(screen.getByText("The end date cannot be before the start date.")).toBeInTheDocument();
    expect(push).not.toHaveBeenCalled();
  });

  it("shows backend 400 field errors next to the filters (GEN-02)", async () => {
    mockServerFetch.mockRejectedValue(
      new ApiError(400, "Validation failed", { to: ["To must be the same as or later than from"] }),
    );
    await renderPage({ from: "2026-12-05", to: "2026-12-01" });
    expect(screen.getByText("To must be the same as or later than from")).toBeInTheDocument();
    expect(screen.getByLabelText("To")).toHaveAttribute("aria-invalid", "true");
    expect(screen.queryByRole("list", { name: "Audit log entries" })).toBeNull();
  });

  it("shows an empty state with a way back to all entries when nothing matches", async () => {
    mockServerFetch.mockResolvedValue(PAGE([], { totalPages: 0 }));
    await renderPage({ action: "REPORT_DISMISSED" });
    expect(screen.getByText("No entries match these filters")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Show all entries" })).toHaveAttribute("href", "/admin/system/audit-logs");
  });

  it("shows session recovery on 401", async () => {
    mockServerFetch.mockRejectedValue(new ApiError(401, "Not authenticated"));
    await renderPage();
    expect(screen.getByText("session recovery")).toBeInTheDocument();
  });

  it("shows an error with 'Try again' for other errors", async () => {
    mockServerFetch.mockRejectedValue(new ApiError(500, "Internal server error"));
    await renderPage({ targetType: "hotel" });
    expect(screen.getByText("We couldn't load the audit log")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Try again" })).toHaveAttribute("href", "/admin/system/audit-logs?targetType=hotel");
  });
});
