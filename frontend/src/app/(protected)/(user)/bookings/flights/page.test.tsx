import { fireEvent, render, screen } from "@testing-library/react";
import { use } from "react";

import MyFlightBookingsPage, { dynamic } from "./page";

// The panel is an async Server Component with its own tests (bookings-panel.test.tsx);
// here it only reports what it was asked to show, or suspends like a list that is loading.
let suspendPanel = false;
const never = new Promise<never>(() => {});
jest.mock("./bookings-panel", () => ({
  BookingsPanel: ({ group, page }: { group: string; page: number }) => {
    if (suspendPanel) use(never);
    return (
      <p>
        panel {group} page {page}
      </p>
    );
  },
}));

async function renderPage(params: Record<string, string | string[]> = {}) {
  render(await MyFlightBookingsPage({ searchParams: Promise.resolve(params) }));
}

const tab = (name: string) => screen.getByRole("tab", { name });

beforeEach(() => {
  suspendPanel = false;
});

describe("/bookings/flights page (FLT-7, FLT-25)", () => {
  it("PDF §9: is Dynamic SSR (rendered on every request, never cached)", () => {
    expect(dynamic).toBe("force-dynamic");
  });

  it("FLT-25: opens on the Upcoming tab, page 1, with the three tabs in order", async () => {
    await renderPage();

    expect(screen.getByRole("heading", { level: 1, name: "My flight bookings" })).toBeInTheDocument();
    expect(screen.getByRole("tablist", { name: "Flight booking groups" })).toBeInTheDocument();
    expect(screen.getAllByRole("tab").map((t) => t.textContent)).toEqual(["Upcoming", "Past", "Cancelled"]);
    expect(tab("Upcoming")).toHaveAttribute("aria-selected", "true");
    expect(tab("Past")).toHaveAttribute("aria-selected", "false");
    expect(tab("Cancelled")).toHaveAttribute("aria-selected", "false");
    expect(screen.getByText("panel upcoming page 1")).toBeInTheDocument();
  });

  it.each([
    [{ tab: "past" }, "Past", "panel past page 1"],
    [{ tab: "cancelled", page: "3" }, "Cancelled", "panel cancelled page 3"],
    [{ page: "2" }, "Upcoming", "panel upcoming page 2"],
  ])("reads the tab and page from the URL %o", async (params, selected, panel) => {
    await renderPage(params);
    expect(tab(selected)).toHaveAttribute("aria-selected", "true");
    expect(screen.getByText(panel)).toBeInTheDocument();
  });

  it.each([
    [{ tab: "pending" }, "panel upcoming page 1"],
    [{ tab: "PAST" }, "panel upcoming page 1"],
    [{ tab: ["past", "cancelled"] }, "panel past page 1"],
    [{ page: "0" }, "panel upcoming page 1"],
    [{ page: "-2" }, "panel upcoming page 1"],
    [{ page: "abc" }, "panel upcoming page 1"],
    [{ page: "2.5" }, "panel upcoming page 1"],
    [{ tab: "nope", page: "x" }, "panel upcoming page 1"],
  ])("falls back safely for invalid parameters %o (no error)", async (params, panel) => {
    await expect(renderPage(params)).resolves.toBeUndefined();
    expect(screen.getByText(panel)).toBeInTheDocument();
  });

  it("each tab links to page 1 of its group, so changing tab resets the page", async () => {
    await renderPage({ tab: "past", page: "4" });

    expect(tab("Upcoming")).toHaveAttribute("href", "/bookings/flights");
    expect(tab("Past")).toHaveAttribute("href", "/bookings/flights?tab=past");
    expect(tab("Cancelled")).toHaveAttribute("href", "/bookings/flights?tab=cancelled");
  });

  it("accessibility: the tab panel is labelled by the selected tab and controlled by every tab", async () => {
    await renderPage({ tab: "cancelled" });

    const panel = screen.getByRole("tabpanel", { name: "Cancelled" });
    expect(panel).toHaveTextContent("panel cancelled page 1");
    for (const t of screen.getAllByRole("tab")) expect(t).toHaveAttribute("aria-controls", panel.id);
  });

  it("accessibility: only the selected tab is in the Tab order; arrows, Home and End move the focus", async () => {
    await renderPage({ tab: "past" });

    expect(tab("Past")).toHaveAttribute("tabindex", "0");
    expect(tab("Upcoming")).toHaveAttribute("tabindex", "-1");
    expect(tab("Cancelled")).toHaveAttribute("tabindex", "-1");

    tab("Past").focus();
    fireEvent.keyDown(tab("Past"), { key: "ArrowRight" });
    expect(tab("Cancelled")).toHaveFocus();
    fireEvent.keyDown(tab("Cancelled"), { key: "ArrowRight" });
    expect(tab("Upcoming")).toHaveFocus();
    fireEvent.keyDown(tab("Upcoming"), { key: "ArrowLeft" });
    expect(tab("Cancelled")).toHaveFocus();
    fireEvent.keyDown(tab("Cancelled"), { key: "Home" });
    expect(tab("Upcoming")).toHaveFocus();
    fireEvent.keyDown(tab("Upcoming"), { key: "End" });
    expect(tab("Cancelled")).toHaveFocus();
    // Moving the focus never changes the selected tab (manual activation: Enter opens the link).
    expect(tab("Past")).toHaveAttribute("aria-selected", "true");
  });

  it("GEN-16: shows the loading state while the selected list loads", async () => {
    suspendPanel = true;
    await renderPage({ tab: "past" });

    expect(screen.getByRole("status")).toHaveTextContent("Loading your flight bookings…");
    expect(screen.queryByText(/panel/)).not.toBeInTheDocument();
    expect(tab("Past")).toHaveAttribute("aria-selected", "true");
  });
});
