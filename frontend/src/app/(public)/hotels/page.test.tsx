import { render, screen, within } from "@testing-library/react";

import { ApiError } from "@/lib/api";
import { serverFetch } from "@/lib/api/server";

import HotelSearchPage from "./page";

jest.mock("@/lib/api/server", () => ({ serverFetch: jest.fn() }));
jest.mock("./search-form", () => ({
  HotelSearchForm: ({ initialErrors }: { initialErrors: Record<string, string[]> }) => (
    <p>search form{Object.keys(initialErrors).length > 0 ? ` with errors ${JSON.stringify(initialErrors)}` : ""}</p>
  ),
}));
const mockServerFetch = serverFetch as jest.MockedFunction<typeof serverFetch>;

const SEARCH = { country: "c-eg", checkIn: "2026-12-10", checkOut: "2026-12-14", guests: "3", rooms: "2" };
const HOTEL = {
  id: "h1",
  name: "Nile Palace",
  address: "1 Corniche El Nil Street",
  city: "c-cairo",
  country: "c-eg",
  starRating: 5,
  image: "/api/uploads/hotel/1.jpg",
  averageRating: 4.5,
  reviewCount: 12,
  availableRooms: 3,
  lowestPricePerNight: 1500,
};

async function renderPage(params: Record<string, string> = SEARCH) {
  render(await HotelSearchPage({ searchParams: Promise.resolve(params) }));
}

beforeEach(() => mockServerFetch.mockReset());

describe("/hotels page (HTL-11, HTL-12, GEN-04, GEN-05)", () => {
  it("shows only the form before a search, without calling the backend", async () => {
    await renderPage({});
    expect(screen.getByRole("heading", { name: "Find a hotel" })).toBeInTheDocument();
    expect(screen.getByText("search form")).toBeInTheDocument();
    expect(mockServerFetch).not.toHaveBeenCalled();
  });

  it("searches on the server with the URL's query and page, and shows the results", async () => {
    mockServerFetch.mockResolvedValue({
      items: [HOTEL, { ...HOTEL, id: "h2", name: "Desert Inn", image: null, reviewCount: 0, averageRating: 0, availableRooms: 1 }],
      total: 12,
      page: 2,
      pageSize: 10,
      totalPages: 2,
    });
    await renderPage({ ...SEARCH, sortBy: "price", sortOrder: "asc", page: "2" });
    expect(mockServerFetch).toHaveBeenCalledWith(
      "/hotels/search?country=c-eg&checkIn=2026-12-10&checkOut=2026-12-14&guests=3&rooms=2&sortBy=price&sortOrder=asc&page=2",
    );
    expect(screen.getByRole("heading", { name: "12 hotels found" })).toBeInTheDocument();
    expect(screen.getByText(/4 nights · 3 guests · 2 rooms/)).toBeInTheDocument();

    const [palace, inn] = screen.getAllByRole("listitem").filter((li) => li.querySelector("h3"));
    expect(within(palace).getByText("USD 1,500.00")).toBeInTheDocument();
    expect(within(palace).getByText("4.5 / 5 (12 reviews)")).toBeInTheDocument();
    expect(within(palace).getByText("3 rooms free for your stay")).toBeInTheDocument();
    expect(within(palace).getByRole("img", { name: "Photo of Nile Palace" })).toHaveAttribute("src", "/api/uploads/hotel/1.jpg");
    expect(within(palace).getByRole("link", { name: "See rooms at Nile Palace" })).toHaveAttribute(
      "href",
      "/hotels/h1?checkIn=2026-12-10&checkOut=2026-12-14",
    );
    expect(within(inn).getByText("No reviews yet")).toBeInTheDocument();
    expect(within(inn).getByText("No photo yet")).toBeInTheDocument();
    expect(within(inn).getByText("1 room free for your stay")).toBeInTheDocument();

    const pages = screen.getByRole("navigation", { name: "Hotel results pages" });
    expect(within(pages).getByRole("link", { name: /1/ })).toHaveAttribute(
      "href",
      "/hotels?country=c-eg&checkIn=2026-12-10&checkOut=2026-12-14&guests=3&rooms=2&sortBy=price&sortOrder=asc",
    );
  });

  it("shows the empty state when nothing matches", async () => {
    mockServerFetch.mockResolvedValue({ items: [], total: 0, page: 1, pageSize: 10, totalPages: 0 });
    await renderPage();
    expect(screen.getByText("No hotels found")).toBeInTheDocument();
    expect(screen.getByText(/No hotel has enough free rooms/)).toBeInTheDocument();
  });

  it("sends the backend's 400 field errors back to the form", async () => {
    mockServerFetch.mockRejectedValue(new ApiError(400, "Validation failed", { checkIn: ["Check-in cannot be in the past"] }));
    await renderPage({ ...SEARCH, checkIn: "2020-01-01" });
    expect(screen.getByText(/search form with errors .*Check-in cannot be in the past/)).toBeInTheDocument();
    expect(screen.getByText("Please fix the highlighted fields and search again.")).toBeInTheDocument();
  });

  it("shows an error state when the search fails", async () => {
    mockServerFetch.mockRejectedValue(new ApiError(500, "Server error"));
    await renderPage();
    expect(screen.getByText("We couldn't search hotels")).toBeInTheDocument();
    expect(screen.getByText("Server error")).toBeInTheDocument();
  });
});
