import { fireEvent, render, screen, within } from "@testing-library/react";

import { ApiError } from "@/lib/api";
import { serverFetch } from "@/lib/api/server";

import AccountsPage from "./page";

jest.mock("@/lib/api/server", () => ({ serverFetch: jest.fn() }));
jest.mock("@/components/auth", () => ({ SessionRecovery: () => <p>session recovery</p> }));
jest.mock("./account-actions", () => ({
  AccountActions: ({ account }: { account: { email: string } }) => <p>actions for {account.email}</p>,
}));
const push = jest.fn();
jest.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));

const mockServerFetch = serverFetch as jest.MockedFunction<typeof serverFetch>;

const account = (id: string, extra: object = {}) => ({
  id,
  firstName: "Sara",
  lastName: "Mohamed",
  email: `${id}@example.com`,
  role: "user",
  status: "active",
  registeredAt: "2026-11-10T09:30:00.000Z",
  ...extra,
});
const PAGE = (items: object[], extra: object = {}) => ({
  items,
  total: items.length,
  page: 1,
  pageSize: 10,
  totalPages: 1,
  ...extra,
});

async function renderPage(search: Record<string, string> = {}) {
  render(await AccountsPage({ searchParams: Promise.resolve(search) }));
}

beforeEach(() => {
  mockServerFetch.mockReset();
  push.mockReset();
});

describe("/admin/system/accounts page (ACC-14)", () => {
  it("lists name, email, role, status and registration date, with the row actions", async () => {
    mockServerFetch.mockResolvedValue(
      PAGE([account("u1"), account("m1", { firstName: "Omar", lastName: "Ali", role: "moderator", status: "suspended" })]),
    );
    await renderPage();

    expect(mockServerFetch).toHaveBeenCalledWith("/admin/accounts?page=1");
    expect(screen.getByText("2 accounts")).toBeInTheDocument();
    const rows = within(screen.getByRole("list", { name: "Accounts" })).getAllByRole("listitem");
    expect(rows).toHaveLength(2);
    expect(within(rows[0]).getByRole("heading", { name: "Sara Mohamed" })).toBeInTheDocument();
    expect(within(rows[0]).getByText("u1@example.com")).toBeInTheDocument();
    expect(within(rows[0]).getByText("User")).toBeInTheDocument();
    expect(within(rows[0]).getByText("Active")).toBeInTheDocument();
    expect(within(rows[0]).getByText("10 Nov 2026")).toBeInTheDocument();
    expect(within(rows[0]).getByText("actions for u1@example.com")).toBeInTheDocument();
    expect(within(rows[1]).getByText("Moderator")).toBeInTheDocument();
    expect(within(rows[1]).getByText("Suspended")).toBeInTheDocument();
  });

  it("sends the URL filters and page to the backend and keeps them in the page links (GEN-05)", async () => {
    mockServerFetch.mockResolvedValue(PAGE([account("u1")], { page: 2, total: 25, totalPages: 3 }));
    await renderPage({ search: "sara", role: "user", status: "active", page: "2" });

    expect(mockServerFetch).toHaveBeenCalledWith("/admin/accounts?search=sara&role=user&status=active&page=2");
    expect(screen.getByLabelText("Name or email")).toHaveValue("sara");
    expect(screen.getByLabelText("Role")).toHaveValue("user");
    expect(screen.getByLabelText("Status")).toHaveValue("active");
    const pages = screen.getByRole("navigation", { name: "Account pages" });
    expect(within(pages).getByRole("link", { name: /3/ })).toHaveAttribute(
      "href",
      "/admin/system/accounts?search=sara&role=user&status=active&page=3",
    );
  });

  it("applying the filters goes to page 1 with the new filters", async () => {
    mockServerFetch.mockResolvedValue(PAGE([account("u1")], { page: 2, total: 25, totalPages: 3 }));
    await renderPage({ page: "2" });

    fireEvent.change(screen.getByLabelText("Name or email"), { target: { value: " omar " } });
    fireEvent.change(screen.getByLabelText("Role"), { target: { value: "moderator" } });
    fireEvent.change(screen.getByLabelText("Status"), { target: { value: "suspended" } });
    fireEvent.click(screen.getByRole("button", { name: "Search" }));
    expect(push).toHaveBeenCalledWith("/admin/system/accounts?search=omar&role=moderator&status=suspended");
  });

  it("refuses a search longer than 100 characters before sending", async () => {
    mockServerFetch.mockResolvedValue(PAGE([account("u1")]));
    await renderPage();
    fireEvent.change(screen.getByLabelText("Name or email"), { target: { value: "a".repeat(101) } });
    fireEvent.click(screen.getByRole("button", { name: "Search" }));
    expect(screen.getByText("Search must be at most 100 characters")).toBeInTheDocument();
    expect(push).not.toHaveBeenCalled();
  });

  it("shows an empty state with a way back to all accounts when nothing matches", async () => {
    mockServerFetch.mockResolvedValue(PAGE([]));
    await renderPage({ search: "nobody" });
    expect(screen.getByText("No accounts match these filters")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Show all accounts" })).toHaveAttribute("href", "/admin/system/accounts");
  });

  it("shows backend 400 field errors next to the filters (GEN-02)", async () => {
    mockServerFetch.mockRejectedValue(
      new ApiError(400, "Validation failed", { search: ["Search must be at most 100 characters"] }),
    );
    await renderPage({ search: "x" });
    expect(screen.getByText("Search must be at most 100 characters")).toBeInTheDocument();
    expect(screen.queryByRole("list", { name: "Accounts" })).toBeNull();
  });

  it("shows session recovery on 401", async () => {
    mockServerFetch.mockRejectedValue(new ApiError(401, "Not authenticated"));
    await renderPage();
    expect(screen.getByText("session recovery")).toBeInTheDocument();
  });

  it("shows an error with 'Try again' for other errors (403 included)", async () => {
    mockServerFetch.mockRejectedValue(new ApiError(403, "You do not have permission to perform this action"));
    await renderPage({ role: "user", page: "2" });
    expect(screen.getByText("We couldn't load the accounts")).toBeInTheDocument();
    expect(screen.getByText("You do not have permission to perform this action")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Try again" })).toHaveAttribute("href", "/admin/system/accounts?role=user&page=2");
  });
});
