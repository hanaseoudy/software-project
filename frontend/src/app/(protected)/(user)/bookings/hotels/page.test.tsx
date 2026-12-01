import { render, screen } from "@testing-library/react";
import { use } from "react";

import MyHotelReservationsPage, { dynamic } from "./page";

jest.mock("@/lib/api/server", () => ({ serverFetch: jest.fn() }));

// The view is an async Server Component with its own tests (reservations-view.test.tsx); here
// it only reports what it was asked to show, or suspends like a list that is loading.
let suspendView = false;
const never = new Promise<never>(() => {});
jest.mock("./reservations-view", () => ({
  ...jest.requireActual("./reservations-view"),
  ReservationsView: ({ group, page }: { group: string; page: number }) => {
    if (suspendView) use(never);
    return (
      <p>
        view {group} page {page}
      </p>
    );
  },
}));

async function renderPage(params: Record<string, string | string[] | undefined> = {}) {
  render(await MyHotelReservationsPage({ searchParams: Promise.resolve(params) }));
}

beforeEach(() => {
  suspendView = false;
});

describe("/bookings/hotels page (HTL-7, HTL-20)", () => {
  it("PDF §9: is Dynamic SSR (rendered on every request, never cached)", () => {
    expect(dynamic).toBe("force-dynamic");
  });

  it("HTL-20: opens on the Upcoming tab, page 1", async () => {
    await renderPage();
    expect(screen.getByRole("heading", { level: 1, name: "My hotel reservations" })).toBeInTheDocument();
    expect(screen.getByText("view upcoming page 1")).toBeInTheDocument();
  });

  it.each([
    [{ tab: "past" }, "view past page 1"],
    [{ tab: "cancelled", page: "3" }, "view cancelled page 3"],
    [{ page: "2" }, "view upcoming page 2"],
    [{ tab: ["past", "cancelled"] }, "view past page 1"],
  ])("reads the tab and page from the URL %o", async (params, view) => {
    await renderPage(params);
    expect(screen.getByText(view)).toBeInTheDocument();
  });

  it.each([
    { tab: "pending" },
    { tab: "PAST" },
    { tab: "expired" },
    { page: "0" },
    { page: "-1" },
    { page: "abc" },
    { page: "1.5" },
    { tab: "x", page: "y" },
  ])("falls back to Upcoming, page 1 for invalid parameters %o (no error)", async (params) => {
    await expect(renderPage(params)).resolves.toBeUndefined();
    expect(screen.getByText("view upcoming page 1")).toBeInTheDocument();
  });

  it("GEN-16: while the list loads, the tabs stay (selected tab, no counts yet) and the panel shows the loading state", async () => {
    suspendView = true;
    await renderPage({ tab: "past" });

    expect(screen.getByRole("tab", { name: "Past" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("tab", { name: "Upcoming" })).toHaveAttribute("aria-selected", "false");
    const panel = screen.getByRole("tabpanel", { name: "Past" });
    expect(panel).toHaveTextContent("Loading your hotel reservations…");
    expect(screen.getByRole("status")).toHaveAttribute("aria-busy", "true");
    expect(screen.queryByText(/^view /)).not.toBeInTheDocument();
  });
});
