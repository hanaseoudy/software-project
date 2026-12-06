import { render, screen, within } from "@testing-library/react";

import { ApiError } from "@/lib/api";
import { serverFetch } from "@/lib/api/server";

import ProvidersPage from "./page";

jest.mock("@/lib/api/server", () => ({ serverFetch: jest.fn() }));
jest.mock("@/components/auth", () => ({ SessionRecovery: () => <p>session recovery</p> }));
jest.mock("./provider-actions", () => ({
  ProviderActions: ({ provider, type }: { provider: { name: string }; type: string }) => (
    <p>
      actions for {type} {provider.name}
    </p>
  ),
}));

const mockServerFetch = serverFetch as jest.MockedFunction<typeof serverFetch>;

const PAGE = (items: object[], extra: object = {}) => ({
  items,
  total: items.length,
  page: 1,
  pageSize: 10,
  totalPages: 1,
  ...extra,
});

async function renderPage(search: Record<string, string> = {}) {
  render(await ProvidersPage({ searchParams: Promise.resolve(search) }));
}

beforeEach(() => mockServerFetch.mockReset());

describe("/admin/system/providers page (ACC-15)", () => {
  it("lists airlines with their status and row actions by default", async () => {
    mockServerFetch.mockResolvedValue(
      PAGE([
        { id: "a1", name: "EgyptAir", code: "MS", isActive: true },
        { id: "a2", name: "Old Air", code: "OA", isActive: false },
      ]),
    );
    await renderPage();

    expect(mockServerFetch).toHaveBeenCalledWith("/airlines?page=1");
    expect(screen.getByRole("link", { name: "Airlines" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByText("2 airlines")).toBeInTheDocument();
    const rows = within(screen.getByRole("list", { name: "Airlines" })).getAllByRole("listitem");
    expect(within(rows[0]).getByRole("heading", { name: "EgyptAir (MS)" })).toBeInTheDocument();
    expect(within(rows[0]).getByText("Active")).toBeInTheDocument();
    expect(within(rows[0]).getByText("actions for airline EgyptAir")).toBeInTheDocument();
    expect(within(rows[1]).getByText("Deactivated")).toBeInTheDocument();
  });

  it("shows hotels on the hotel tab and keeps the tab in the page links (GEN-05)", async () => {
    mockServerFetch.mockResolvedValue(
      PAGE([{ id: "h1", name: "Nile Palace", isActive: true }], { page: 2, total: 25, totalPages: 3 }),
    );
    await renderPage({ type: "hotel", page: "2" });

    expect(mockServerFetch).toHaveBeenCalledWith("/hotels?page=2");
    expect(screen.getByRole("link", { name: "Hotels" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByText("actions for hotel Nile Palace")).toBeInTheDocument();
    const pages = screen.getByRole("navigation", { name: "Hotel pages" });
    expect(within(pages).getByRole("link", { name: /3/ })).toHaveAttribute("href", "/admin/system/providers?type=hotel&page=3");
    expect(screen.getByRole("link", { name: "Create a hotel" })).toHaveAttribute("href", "/admin/system/hotels/new");
  });

  it("shows an empty state with a link to create one", async () => {
    mockServerFetch.mockResolvedValue(PAGE([], { totalPages: 0 }));
    await renderPage({ type: "hotel" });
    expect(screen.getByText("No hotels yet")).toBeInTheDocument();
    expect(screen.getAllByRole("link", { name: "Create a hotel" })[0]).toHaveAttribute("href", "/admin/system/hotels/new");
  });

  it("shows session recovery on 401", async () => {
    mockServerFetch.mockRejectedValue(new ApiError(401, "Not authenticated"));
    await renderPage();
    expect(screen.getByText("session recovery")).toBeInTheDocument();
  });

  it("shows an error with 'Try again' for other errors", async () => {
    mockServerFetch.mockRejectedValue(new ApiError(500, "Internal server error"));
    await renderPage({ type: "hotel", page: "2" });
    expect(screen.getByText("We couldn't load the hotels")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Try again" })).toHaveAttribute("href", "/admin/system/providers?type=hotel&page=2");
  });
});
