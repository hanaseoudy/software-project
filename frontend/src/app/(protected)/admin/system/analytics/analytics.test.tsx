import { fireEvent, render, screen, within } from "@testing-library/react";

import { ApiError } from "@/lib/api";
import { serverFetch } from "@/lib/api/server";

import { AnalyticsFilters } from "./analytics-filters";
import { analyticsPath, filtersHref, periodText, readFilters, validateFilters, type ProviderAnalytics } from "./analytics-query";
import ProviderAnalyticsPage from "./page";

const push = jest.fn();
jest.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));
jest.mock("@/lib/api/server", () => ({ serverFetch: jest.fn() }));
jest.mock("@/components/auth", () => ({ SessionRecovery: () => <p>session recovery</p> }));
const mockServerFetch = serverFetch as jest.MockedFunction<typeof serverFetch>;

const DATA: ProviderAnalytics = {
  period: { from: "2026-11-01", to: "2026-11-30" },
  currency: "USD",
  summary: { bookings: 12, cancelled: 2, revenue: 3450.5 },
  items: [
    { type: "hotel", id: "h1", name: "Nile View Hotel", bookings: 7, cancelled: 1, revenue: 2100, averageBookingValue: 300 },
    { type: "airline", id: "a1", name: "EgyptAir", bookings: 5, cancelled: 1, revenue: 1350.5, averageBookingValue: 270.1 },
  ],
  total: 12,
  page: 2,
  pageSize: 10,
  totalPages: 2,
};

async function renderPage(query: Record<string, string> = {}) {
  render(await ProviderAnalyticsPage({ searchParams: Promise.resolve(query) }));
}

beforeEach(() => {
  push.mockReset();
  mockServerFetch.mockReset();
});

describe("analytics query helpers (BON-01)", () => {
  it("reads the filters from the URL and ignores an unknown type", () => {
    expect(readFilters({ type: "hotel", from: "2026-11-01", to: "2026-11-30" })).toEqual({ type: "hotel", from: "2026-11-01", to: "2026-11-30" });
    expect(readFilters({ type: "car" })).toEqual({ type: "", from: "", to: "" });
  });

  it("builds the backend request and the page URL", () => {
    expect(analyticsPath({ type: "flight", from: "2026-11-01", to: "" }, 3)).toBe("/admin/analytics/providers?type=flight&from=2026-11-01&page=3");
    expect(analyticsPath({ type: "", from: "", to: "" }, 1)).toBe("/admin/analytics/providers?page=1");
    expect(filtersHref({ type: "", from: "", to: "2026-11-30" })).toBe("/admin/system/analytics?to=2026-11-30");
    expect(filtersHref({ type: "", from: "", to: "" })).toBe("/admin/system/analytics");
  });

  it("describes the period", () => {
    expect(periodText("2026-11-01", "2026-11-30")).toBe("1 Nov 2026 to 30 Nov 2026");
    expect(periodText("2026-11-01", null)).toBe("From 1 Nov 2026");
    expect(periodText(null, "2026-11-30")).toBe("Until 30 Nov 2026");
    expect(periodText(null, null)).toBe("All time");
  });

  it("rejects an end date before the start date (UX only)", () => {
    expect(validateFilters({ type: "", from: "2026-11-30", to: "2026-11-01" }).to).toHaveLength(1);
    expect(validateFilters({ type: "", from: "2026-11-01", to: "2026-11-30" })).toEqual({});
  });
});

describe("AnalyticsFilters (BON-01)", () => {
  it("applies the provider type and period through the URL (back to page 1)", () => {
    render(<AnalyticsFilters initial={{ type: "", from: "", to: "" }} />);
    fireEvent.change(screen.getByLabelText("Provider type"), { target: { value: "hotel" } });
    fireEvent.change(screen.getByLabelText("From"), { target: { value: "2026-11-01" } });
    fireEvent.change(screen.getByLabelText("To"), { target: { value: "2026-11-30" } });
    fireEvent.click(screen.getByRole("button", { name: "Show results" }));
    expect(push).toHaveBeenCalledWith("/admin/system/analytics?type=hotel&from=2026-11-01&to=2026-11-30");
  });

  it("does not apply an end date before the start date", () => {
    render(<AnalyticsFilters initial={{ type: "", from: "2026-11-30", to: "2026-11-01" }} />);
    fireEvent.click(screen.getByRole("button", { name: "Show results" }));
    expect(screen.getByText("The end date cannot be before the start date.")).toBeInTheDocument();
    expect(push).not.toHaveBeenCalled();
  });

  it("GEN-02: shows the backend's field errors and offers to clear the filters", () => {
    render(<AnalyticsFilters initial={{ type: "", from: "nope", to: "" }} errors={{ from: ["From must be a valid date (YYYY-MM-DD)"] }} />);
    expect(screen.getByText("From must be a valid date (YYYY-MM-DD)")).toBeInTheDocument();
    expect(screen.getByLabelText("From")).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByRole("link", { name: "Clear filters" })).toHaveAttribute("href", "/admin/system/analytics");
  });
});

describe("/admin/system/analytics page (BON-01)", () => {
  it("BON-01: loads the analytics on the server for the filters and page in the URL", async () => {
    mockServerFetch.mockResolvedValue(DATA);
    await renderPage({ type: "hotel", from: "2026-11-01", to: "2026-11-30", page: "2" });
    expect(mockServerFetch).toHaveBeenCalledWith("/admin/analytics/providers?type=hotel&from=2026-11-01&to=2026-11-30&page=2");
  });

  it("BON-01: shows the totals summary for the period", async () => {
    mockServerFetch.mockResolvedValue(DATA);
    await renderPage();
    expect(screen.getByRole("heading", { name: /Totals · 1 Nov 2026 to 30 Nov 2026/ })).toBeInTheDocument();
    expect(screen.getByText("Bookings", { selector: "dt" }).nextSibling).toHaveTextContent("12");
    expect(screen.getByText("Revenue", { selector: "dt" }).nextSibling).toHaveTextContent("USD 3,450.50");
    expect(screen.getByText("Cancelled bookings").nextSibling).toHaveTextContent("2");
  });

  it("BON-01: lists the providers in the backend's order (highest revenue first) with their rank on this page", async () => {
    mockServerFetch.mockResolvedValue(DATA);
    await renderPage({ page: "2" });
    const rows = within(screen.getByRole("table")).getAllByRole("row").slice(1);
    expect(rows.map((r) => within(r).getAllByRole("cell")[0].textContent)).toEqual(["11", "12"]);
    expect(within(rows[0]).getByRole("rowheader")).toHaveTextContent("Nile View Hotel");
    expect(rows[0]).toHaveTextContent("Hotel");
    expect(rows[0]).toHaveTextContent("USD 2,100.00");
    expect(rows[0]).toHaveTextContent("USD 300.00");
    expect(rows[1]).toHaveTextContent("Airline");
  });

  it("GEN-05: shows the shared pagination and keeps the filters in its links", async () => {
    mockServerFetch.mockResolvedValue(DATA);
    await renderPage({ type: "hotel", page: "2" });
    expect(screen.getByRole("link", { name: /page 1/i })).toHaveAttribute("href", "/admin/system/analytics?type=hotel");
  });

  it("GEN-04: a friendly empty state when no provider has bookings", async () => {
    mockServerFetch.mockResolvedValue({ ...DATA, summary: { bookings: 0, cancelled: 0, revenue: 0 }, items: [], total: 0, page: 1, totalPages: 0 });
    await renderPage({ from: "2020-01-01", to: "2020-01-31" });
    expect(screen.getByRole("heading", { name: "No bookings to show" })).toBeInTheDocument();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
  });

  it("GEN-05: a page past the last one offers the first page", async () => {
    mockServerFetch.mockResolvedValue({ ...DATA, items: [], page: 9 });
    await renderPage({ type: "flight", page: "9" });
    expect(screen.getByRole("link", { name: "Go to the first page" })).toHaveAttribute("href", "/admin/system/analytics?type=flight");
  });

  it("GEN-02: invalid filters in the URL show the backend's message next to the field", async () => {
    mockServerFetch.mockRejectedValue(new ApiError(400, "Validation failed", { from: ["From must be a valid date (YYYY-MM-DD)"] }));
    await renderPage({ from: "nope" });
    expect(screen.getByText("From must be a valid date (YYYY-MM-DD)")).toBeInTheDocument();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
  });

  it("ACC-04: an expired session (401) renders the session recovery instead of re-throwing", async () => {
    mockServerFetch.mockRejectedValue(new ApiError(401, "Please log in to continue."));
    await expect(renderPage()).resolves.toBeUndefined();
    expect(screen.getByText("session recovery")).toBeInTheDocument();
  });

  it("GEN-16: a 403 or server error shows the message and a way to try again", async () => {
    mockServerFetch.mockRejectedValue(new ApiError(403, "You do not have permission to perform this action"));
    await renderPage({ page: "2" });
    expect(screen.getByRole("alert")).toHaveTextContent("You do not have permission to perform this action");
    expect(screen.getByRole("link", { name: /Try again/ })).toHaveAttribute("href", "/admin/system/analytics?page=2");
  });
});
