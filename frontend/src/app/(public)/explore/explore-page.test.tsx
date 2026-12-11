import { render, screen, within } from "@testing-library/react";

import { ApiError } from "@/lib/api";
import { serverFetch } from "@/lib/api/server";

import ExplorePage from "./page";
import type { ExploreResult } from "./explore-data";

jest.mock("@/lib/api/server", () => ({ serverFetch: jest.fn() }));
jest.mock("@/components/reference-data", () => ({
  CountryPicker: ({ label, error }: { label: string; error?: string[] }) => <label>{label}<select aria-label={label} />{error?.map((message) => <span key={message}>{message}</span>)}</label>,
  CityPicker: ({ label, error }: { label: string; error?: string[] }) => <label>{label}<select aria-label={label} />{error?.map((message) => <span key={message}>{message}</span>)}</label>,
}));
const mockServerFetch = jest.mocked(serverFetch);

const item = (n: number) => ({ id: `it${n}`, title: `Trip ${n}`, countryIds: ["EG", "AE"], startDate: "2026-12-17", visibility: "PUBLIC" as const, dayCount: 5 });
const result = (items: ReturnType<typeof item>[], page = 1, total = items.length): ExploreResult => ({ items, total, page, pageSize: 10, totalPages: Math.ceil(total / 10) });
const renderPage = async (params: Record<string, string> = {}) => render(await ExplorePage({ searchParams: Promise.resolve(params) }));

beforeEach(() => mockServerFetch.mockReset());

describe("/explore (ITN-21, GEN-02, GEN-05)", () => {
  it("shows result cards that link to the public itinerary page, with country names", async () => {
    mockServerFetch.mockResolvedValue(result([item(1), item(2)]));
    await renderPage({ keyword: "Nile" });
    expect(mockServerFetch).toHaveBeenCalledWith("/itineraries/public/search?keyword=Nile");
    const cards = within(screen.getByRole("list", { name: "Public itinerary results" })).getAllByRole("listitem");
    expect(cards).toHaveLength(2);
    expect(within(cards[0]).getByRole("link", { name: "Trip 1" })).toHaveAttribute("href", "/explore/it1");
    expect(within(cards[0]).getByRole("link", { name: "View itinerary: Trip 1" })).toHaveAttribute("href", "/explore/it1");
    expect(within(cards[0]).getByText("Egypt, United Arab Emirates")).toBeInTheDocument();
    expect(within(cards[0]).getByText("5 days")).toBeInTheDocument();
    expect(screen.getByText("Showing 1-2 of 2 public itineraries")).toBeInTheDocument();
  });

  it("shows page links that keep the filters", async () => {
    mockServerFetch.mockResolvedValue(result([item(11)], 2, 11));
    await renderPage({ country: "EG", page: "2" });
    expect(mockServerFetch).toHaveBeenCalledWith("/itineraries/public/search?country=EG&page=2");
    const pages = screen.getByRole("navigation", { name: "Public itinerary pages" });
    expect(within(pages).getByRole("link", { name: /1/ })).toHaveAttribute("href", "/explore?country=EG");
    expect(screen.getByText("Showing 11-11 of 11 public itineraries")).toBeInTheDocument();
  });

  it("shows the empty state when nothing matches", async () => {
    mockServerFetch.mockResolvedValue(result([]));
    await renderPage({ keyword: "Atlantis" });
    expect(screen.getByText("No public itineraries found")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Clear filters" })).toHaveAttribute("href", "/explore");
  });

  it("offers the first page when a page past the end is requested", async () => {
    mockServerFetch.mockResolvedValue(result([], 5, 3));
    await renderPage({ page: "5" });
    expect(screen.getByText("There are no itineraries on this page")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Go to the first page" })).toHaveAttribute("href", "/explore");
  });

  it("shows backend validation errors under each filter instead of a page error", async () => {
    mockServerFetch.mockRejectedValue(new ApiError(400, "Validation failed", {
      minDays: ["minDays must not be less than 1"], maxDays: ["maxDays must not be greater than 60"], country: ["Unsupported country"], keyword: ["keyword is too long"],
    }));
    await renderPage({ minDays: "0", maxDays: "99" });
    expect(screen.getByLabelText("Minimum trip duration (days)")).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByText("minDays must not be less than 1")).toBeInTheDocument();
    expect(screen.getByText("maxDays must not be greater than 60")).toBeInTheDocument();
    expect(screen.getByText("Unsupported country")).toBeInTheDocument();
    expect(screen.getByText("keyword is too long")).toBeInTheDocument();
    expect(screen.getByText("Fix the highlighted filters and search again.")).toBeInTheDocument();
    expect(screen.queryByText("We couldn't load public itineraries")).not.toBeInTheDocument();
  });

  it("shows a page error with a retry link when the backend fails", async () => {
    mockServerFetch.mockRejectedValue(new ApiError(503, "Service unavailable"));
    await renderPage({ keyword: "Nile" });
    expect(screen.getByText("We couldn't load public itineraries")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Try again" })).toHaveAttribute("href", "/explore?keyword=Nile");
  });
});
