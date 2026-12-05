import { render, screen, within } from "@testing-library/react";

import { ApiError } from "@/lib/api";
import { serverFetch } from "@/lib/api/server";

import HotelReviewsPage from "./page";

jest.mock("@/lib/api/server", () => ({ serverFetch: jest.fn() }));
jest.mock("@/components/auth", () => ({ SessionRecovery: () => <p>session recovery</p> }));
jest.mock("./reply-form", () => ({
  ReplyForm: ({ reviewId }: { reviewId: string }) => <p>reply form for {reviewId}</p>,
  PostedReply: ({ reply }: { reply: { text: string } }) => <p>posted reply: {reply.text}</p>,
}));
const mockServerFetch = serverFetch as jest.MockedFunction<typeof serverFetch>;

const ME = { id: "u1", role: "moderator", providerType: "hotel", providerId: "hotel-1" };
const review = (id: string, extra: object = {}) => ({
  id,
  reviewer: { id: "u9", name: "Sara M." },
  rating: 4,
  comment: "Clean rooms and friendly staff.",
  createdAt: "2026-11-18T10:00:00.000Z",
  updatedAt: "2026-11-18T10:00:00.000Z",
  reply: null,
  ...extra,
});
const PAGE = (items: object[], extra: object = {}) => ({
  hotelId: "hotel-1",
  averageRating: 4.25,
  ratingsCount: 12,
  items,
  total: 12,
  page: 1,
  pageSize: 10,
  totalPages: 2,
  ...extra,
});

function routes(map: Record<string, unknown>) {
  mockServerFetch.mockImplementation(async (path: string) => {
    const value = map[path];
    if (value === undefined) throw new Error(`unexpected ${path}`);
    if (value instanceof Error) throw value;
    return value as never;
  });
}

async function renderPage(page?: string) {
  render(await HotelReviewsPage({ searchParams: Promise.resolve(page ? { page } : {}) }));
}

beforeEach(() => mockServerFetch.mockReset());

describe("/hotel/reviews page (HTL-26)", () => {
  it("lists the hotel's reviews with a reply form only where there is no reply", async () => {
    routes({
      "/auth/me": ME,
      "/hotels/hotel-1/reviews?page=1": PAGE([
        review("r1"),
        review("r2", {
          reviewer: { id: null, name: "Deleted user" },
          rating: 2,
          comment: null,
          reply: { text: "Sorry to hear that.", repliedAt: "2026-11-20T10:00:00.000Z" },
        }),
      ]),
    });
    await renderPage();
    expect(screen.getByText("4.25 / 5")).toBeInTheDocument();
    expect(screen.getByText(/average from 12 ratings/)).toBeInTheDocument();
    const [first, second] = within(screen.getByRole("list", { name: "Reviews" })).getAllByRole("listitem");
    expect(within(first).getByText("Sara M.")).toBeInTheDocument();
    expect(within(first).getByLabelText("Rated 4 out of 5")).toBeInTheDocument();
    expect(within(first).getByText("18 Nov 2026")).toBeInTheDocument();
    expect(within(first).getByText("reply form for r1")).toBeInTheDocument();
    expect(within(second).getByText("Deleted user")).toBeInTheDocument();
    expect(within(second).getByText("The guest left a rating without a comment.")).toBeInTheDocument();
    expect(within(second).getByText("posted reply: Sorry to hear that.")).toBeInTheDocument();
    expect(within(second).queryByText(/reply form/)).not.toBeInTheDocument();
  });

  it("reads the page from the URL and links the other pages (GEN-05)", async () => {
    routes({ "/auth/me": ME, "/hotels/hotel-1/reviews?page=2": PAGE([review("r11")], { page: 2 }) });
    await renderPage("2");
    const nav = screen.getByRole("navigation", { name: "Review pages" });
    expect(within(nav).getByRole("link", { name: /1/ })).toHaveAttribute("href", "/hotel/reviews");
  });

  it("shows the empty state when the hotel has no reviews", async () => {
    routes({
      "/auth/me": ME,
      "/hotels/hotel-1/reviews?page=1": PAGE([], { averageRating: 0, ratingsCount: 0, total: 0, totalPages: 0 }),
    });
    await renderPage();
    expect(screen.getByText("No reviews yet")).toBeInTheDocument();
    expect(screen.getByText("No ratings yet")).toBeInTheDocument();
  });

  it("explains when the account has no hotel", async () => {
    routes({ "/auth/me": { ...ME, providerType: null, providerId: null } });
    await renderPage();
    expect(screen.getByText("No hotel is linked to your account")).toBeInTheDocument();
  });

  it("shows session recovery on 401 and the backend message on other errors", async () => {
    routes({ "/auth/me": new ApiError(401, "Unauthorized") });
    await renderPage();
    expect(screen.getByText("session recovery")).toBeInTheDocument();
  });

  it("shows the backend message when the reviews can't load (e.g. 404)", async () => {
    routes({ "/auth/me": ME, "/hotels/hotel-1/reviews?page=1": new ApiError(404, "Hotel not found") });
    await renderPage();
    expect(screen.getByText("We couldn't load your reviews")).toBeInTheDocument();
    expect(screen.getByText("Hotel not found")).toBeInTheDocument();
  });
});
