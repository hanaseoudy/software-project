import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";

import { ToastProvider } from "@/components/feedback";
import type { FavouritesPage } from "@/components/favourites";
import { clearReferenceDataCache } from "@/components/reference-data/reference-data-api";
import { ApiError, apiFetch } from "@/lib/api";
import { serverFetch } from "@/lib/api/server";

import { FavouritesList } from "./favourites-list";
import FavouritesPageRoute from "./page";

const push = jest.fn();
const refresh = jest.fn();
jest.mock("next/navigation", () => ({ useRouter: () => ({ push, refresh }) }));
jest.mock("@/lib/api/server", () => ({ serverFetch: jest.fn() }));
jest.mock("@/components/auth", () => ({ SessionRecovery: () => <p>session recovery</p> }));
jest.mock("@/lib/api", () => {
  const actual = jest.requireActual("@/lib/api");
  return { ...actual, apiFetch: jest.fn() };
});
const mockFetch = apiFetch as jest.MockedFunction<typeof apiFetch>;
const mockServerFetch = serverFetch as jest.MockedFunction<typeof serverFetch>;

const PAGE: FavouritesPage = {
  items: [
    { type: "hotel", id: "h1", favouritedAt: "2026-11-30T10:00:00.000Z", available: true, name: "Nile View Hotel", starRating: 4, averageRating: 4.3, image: "/api/uploads/hotels/a.jpg" },
    { type: "itinerary", id: "i1", favouritedAt: "2026-11-29T10:00:00.000Z", available: true, title: "Cairo to Luxor in 5 days", countryIds: ["EG", "FR"], startDate: "2027-02-01T00:00:00.000Z" },
    { type: "hotel", id: "h2", favouritedAt: "2026-11-28T10:00:00.000Z", available: false },
  ],
  total: 3,
  page: 1,
  pageSize: 10,
  totalPages: 1,
};

beforeEach(() => {
  clearReferenceDataCache();
  push.mockReset();
  refresh.mockReset();
  mockFetch.mockReset();
  mockServerFetch.mockReset();
  mockFetch.mockImplementation(async (path: string) => {
    if (path.startsWith("/countries")) {
      return { items: [{ id: "c1", code: "EG", name: "Egypt", currency: "EGP" }, { id: "c2", code: "FR", name: "France", currency: "EUR" }], total: 2, page: 1, pageSize: 10, totalPages: 1 };
    }
    if (path.startsWith("/favourites/")) return { favourite: false };
    throw new Error(`unexpected ${path}`);
  });
});

async function renderList(page: FavouritesPage = PAGE) {
  render(
    <ToastProvider>
      <FavouritesList initial={page} />
    </ToastProvider>,
  );
  // wait for the country names of the itineraries (GET /api/countries)
  if (page.items.some((i) => i.type === "itinerary" && i.available)) await screen.findByText(/Egypt, France/);
}
const rows = () => within(screen.getByRole("list", { name: "My favourites" })).getAllByRole("listitem");

describe("FavouritesList (BON-02)", () => {
  it("BON-02: shows my saved hotels and public itineraries with links to their pages", async () => {
    await renderList();
    expect(rows()).toHaveLength(3);
    expect(within(rows()[0]).getByRole("link", { name: "Nile View Hotel" })).toHaveAttribute("href", "/hotels/h1");
    expect(rows()[0]).toHaveTextContent("4-star hotel");
    expect(rows()[0]).toHaveTextContent("Guest rating 4.3 / 5");
    expect(within(rows()[1]).getByRole("link", { name: "Cairo to Luxor in 5 days" })).toHaveAttribute("href", "/explore/i1");
    await waitFor(() => expect(rows()[1]).toHaveTextContent("Egypt, France · starts 1 Feb 2027"));
    expect(screen.getByText("3 saved items")).toBeInTheDocument();
  });

  it("BON-02: a hotel without reviews (average 0) says so instead of 0.0 / 5", async () => {
    await renderList({ ...PAGE, items: [{ ...PAGE.items[0], averageRating: 0 } as FavouritesPage["items"][number]], total: 1 });
    expect(rows()[0]).toHaveTextContent("No reviews yet");
    expect(rows()[0]).not.toHaveTextContent("0.0 / 5");
  });

  it("BON-02: an item that is no longer available has no link and can still be removed", async () => {
    await renderList();
    expect(within(rows()[2]).getByText("No longer available")).toBeInTheDocument();
    expect(within(rows()[2]).queryByRole("link")).not.toBeInTheDocument();
    expect(within(rows()[2]).getByRole("button", { name: "Remove Saved hotel from favourites" })).toBeInTheDocument();
  });

  it("GEN-03: Remove asks for confirmation, then sends DELETE and removes the item", async () => {
    await renderList();
    fireEvent.click(screen.getByRole("button", { name: "Remove Nile View Hotel from favourites" }));
    expect(await screen.findByText("Remove from favourites?")).toBeInTheDocument();
    expect(mockFetch).not.toHaveBeenCalledWith("/favourites/hotel/h1", expect.anything());

    fireEvent.click(screen.getByRole("button", { name: "Remove from favourites" }));
    await waitFor(() => expect(rows()).toHaveLength(2));
    expect(mockFetch).toHaveBeenCalledWith("/favourites/hotel/h1", { method: "DELETE" });
    expect(await screen.findByText("Removed from your favourites")).toBeInTheDocument();
    expect(refresh).toHaveBeenCalled();
  });

  it("GEN-03: a failed removal keeps the dialog open with the message", async () => {
    const countries = mockFetch.getMockImplementation()!;
    mockFetch.mockImplementation(async (path: string, init?: unknown) => {
      if (path.startsWith("/favourites/")) throw new ApiError(500, "Something went wrong on our side. Please try again later.");
      return countries(path, init as never);
    });
    await renderList();
    fireEvent.click(screen.getByRole("button", { name: "Remove Nile View Hotel from favourites" }));
    fireEvent.click(await screen.findByRole("button", { name: "Remove from favourites" }));
    expect(await screen.findByText("Something went wrong on our side. Please try again later.")).toBeInTheDocument();
    // the list is behind the open dialog (hidden from screen readers), and still has all 3
    expect(screen.getAllByRole("listitem", { hidden: true })).toHaveLength(3);
  });

  it("GEN-05: removing the last item of a later page goes back one page", async () => {
    await renderList({ ...PAGE, items: [PAGE.items[0]], total: 11, page: 2, totalPages: 2 });
    fireEvent.click(screen.getByRole("button", { name: "Remove Nile View Hotel from favourites" }));
    fireEvent.click(await screen.findByRole("button", { name: "Remove from favourites" }));
    await waitFor(() => expect(push).toHaveBeenCalledWith("/favourites"));
  });

  it("GEN-05: shows the shared pagination when there is more than one page", async () => {
    await renderList({ ...PAGE, total: 25, totalPages: 3 });
    expect(screen.getByRole("link", { name: /page 2/i })).toHaveAttribute("href", "/favourites?page=2");
  });
});

describe("/favourites page (BON-02)", () => {
  async function renderPage(query: Record<string, string> = {}) {
    render(<ToastProvider>{await FavouritesPageRoute({ searchParams: Promise.resolve(query) })}</ToastProvider>);
  }

  it("loads the page in ?page= on the server", async () => {
    mockServerFetch.mockResolvedValue(PAGE);
    await renderPage({ page: "2" });
    expect(mockServerFetch).toHaveBeenCalledWith("/favourites?page=2");
    expect(screen.getByRole("heading", { name: "Favourites" })).toBeInTheDocument();
    expect(screen.getByRole("list", { name: "My favourites" })).toBeInTheDocument();
  });

  it("GEN-04: a friendly empty state with ways to find something to save", async () => {
    mockServerFetch.mockResolvedValue({ items: [], total: 0, page: 1, pageSize: 10, totalPages: 0 });
    await renderPage();
    expect(screen.getByRole("heading", { name: "No favourites yet" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Find hotels" })).toHaveAttribute("href", "/hotels");
    expect(screen.getByRole("link", { name: "Explore itineraries" })).toHaveAttribute("href", "/explore");
  });

  it("GEN-05: a page past the last one offers the first page", async () => {
    mockServerFetch.mockResolvedValue({ items: [], total: 3, page: 4, pageSize: 10, totalPages: 1 });
    await renderPage({ page: "4" });
    expect(screen.getByRole("link", { name: "Go to the first page" })).toHaveAttribute("href", "/favourites");
  });

  it("ACC-04: an expired session (401) renders the session recovery instead of re-throwing", async () => {
    mockServerFetch.mockRejectedValue(new ApiError(401, "Please log in to continue."));
    await expect(renderPage()).resolves.toBeUndefined();
    expect(screen.getByText("session recovery")).toBeInTheDocument();
  });

  it("GEN-16: a failed request shows the message and a way to try again", async () => {
    mockServerFetch.mockRejectedValue(new ApiError(500, "Something went wrong on our side. Please try again later."));
    await renderPage();
    expect(screen.getByRole("alert")).toHaveTextContent("Something went wrong on our side. Please try again later.");
    expect(screen.getByRole("link", { name: /Try again/ })).toHaveAttribute("href", "/favourites?page=1");
  });
});
