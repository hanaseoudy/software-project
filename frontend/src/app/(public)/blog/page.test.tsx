import { fireEvent, render, screen, within } from "@testing-library/react";

import { ApiError } from "@/lib/api";
import { serverFetch } from "@/lib/api/server";

import type { BlogPostSummary, TagSummary } from "./blog-query";
import BlogLoading from "./loading";
import BlogPage, { dynamic } from "./page";

jest.mock("@/lib/api/server", () => ({ serverFetch: jest.fn() }));
const mockServerFetch = serverFetch as jest.MockedFunction<typeof serverFetch>;

const LUXOR: BlogPostSummary = {
  id: "p1",
  title: "Three days in Luxor",
  author: { id: "u1", name: "Mona Adel" },
  createdAt: "2026-11-09T12:00:00.000Z",
  excerpt: "We started the morning at Karnak Temple...",
  tags: ["egypt", "history"],
  images: ["/api/uploads/posts/4f1c.jpg"],
  likesCount: 3,
  commentsCount: 1,
};
const ASWAN: BlogPostSummary = {
  id: "p2",
  title: "Sunset in Aswan",
  author: { id: null, name: "Deleted user" },
  createdAt: "2026-11-01T08:00:00.000Z",
  excerpt: "A felucca ride on the Nile.",
  tags: [],
  images: [],
  likesCount: 1,
  commentsCount: 0,
};

const page = <T,>(items: T[], extra: Partial<{ total: number; page: number; totalPages: number }> = {}) => ({
  items,
  total: items.length,
  page: 1,
  pageSize: 10,
  totalPages: items.length > 0 ? 1 : 0,
  ...extra,
});

const TAGS = page<TagSummary>([
  { name: "egypt", postsCount: 7 },
  { name: "history", postsCount: 2 },
]);

/** GET /api/posts answers `posts`, GET /api/tags answers `tags`. */
function backend(posts: unknown, tags: unknown = TAGS) {
  mockServerFetch.mockImplementation(async (path: string) => {
    const answer = path.startsWith("/tags") ? tags : posts;
    if (answer instanceof Error) throw answer;
    return answer;
  });
}

async function renderPage(params: Record<string, string | string[]> = {}) {
  return render(await BlogPage({ searchParams: Promise.resolve(params) }));
}

const postsRequests = () => mockServerFetch.mock.calls.filter(([path]) => path.startsWith("/posts"));

function cards(): HTMLElement[] {
  return within(screen.getByRole("list", { name: /Latest posts|Search results/ })).getAllByRole("article");
}

const RANKED_NOTE = "Most liked and commented first; newer posts first when tied.";

beforeEach(() => mockServerFetch.mockReset());

describe("/blog list and search (BLG-1: BLG-02, BLG-08, BLG-09, GEN-04, GEN-05)", () => {
  describe("default list (BLG-02)", () => {
    it("asks for page 1 of published posts and the tags, and shows them newest first as returned", async () => {
      backend(page([LUXOR, ASWAN]));
      await renderPage();

      expect(postsRequests()).toEqual([["/posts?page=1"]]);
      expect(mockServerFetch).toHaveBeenCalledWith("/tags");
      expect(cards().map((card) => within(card).getByRole("heading", { level: 3 }).textContent)).toEqual([
        "Three days in Luxor",
        "Sunset in Aswan",
      ]);
      expect(screen.getByText("Newest posts first.")).toBeInTheDocument();
      expect(screen.queryByText(RANKED_NOTE)).not.toBeInTheDocument();
    });

    it("shows title, author, date, excerpt, tags and counts on each card, with a link to the post", async () => {
      backend(page([LUXOR, ASWAN]));
      await renderPage();
      const [luxor, aswan] = cards();

      expect(within(luxor).getByRole("link", { name: "Three days in Luxor" })).toHaveAttribute("href", "/blog/p1");
      expect(within(luxor).getByText(/By Mona Adel/)).toBeInTheDocument();
      expect(within(luxor).getByText("9 Nov 2026")).toHaveAttribute("dateTime", "2026-11-09T12:00:00.000Z");
      expect(within(luxor).getByText("We started the morning at Karnak Temple...")).toBeInTheDocument();
      expect(within(luxor).getByRole("link", { name: "Show posts tagged egypt" })).toHaveAttribute("href", "/blog?tag=egypt");
      expect(within(luxor).getByRole("link", { name: "Show posts tagged history" })).toHaveAttribute("href", "/blog?tag=history");
      expect(within(luxor).getByText("3 likes")).toBeInTheDocument();
      expect(within(luxor).getByText("1 comment")).toBeInTheDocument();

      expect(within(aswan).getByRole("link", { name: "Sunset in Aswan" })).toHaveAttribute("href", "/blog/p2");
      expect(within(aswan).getByText(/By Deleted user/)).toBeInTheDocument();
      expect(within(aswan).getByText("1 like")).toBeInTheDocument();
      expect(within(aswan).getByText("0 comments")).toBeInTheDocument();
      expect(within(aswan).queryByRole("list", { name: /Tags of/ })).not.toBeInTheDocument();
    });

    it("shows the first image as decorative, and a placeholder when there is none or it fails to load", async () => {
      backend(page([LUXOR, ASWAN]));
      const { container } = await renderPage();
      const [luxor, aswan] = cards();

      const image = luxor.querySelector("img");
      expect(image).toHaveAttribute("src", "/api/uploads/posts/4f1c.jpg");
      expect(image).toHaveAttribute("alt", "");
      expect(within(aswan).getByText("No photo")).toBeInTheDocument();

      fireEvent.error(image!);
      expect(within(luxor).getByText("No photo")).toBeInTheDocument();
      expect(container.querySelectorAll("img")).toHaveLength(0);
    });
  });

  describe("keyword search (BLG-09)", () => {
    it("sends the trimmed search and shows the results in the backend's order with the ranking note", async () => {
      // Returned ranked by likes + comments: a test that re-sorted by date or title would fail here.
      const ranked = [
        { ...ASWAN, likesCount: 9, commentsCount: 4 },
        { ...LUXOR, likesCount: 2, commentsCount: 0 },
      ];
      backend(page(ranked, { total: 12, totalPages: 2 }));
      await renderPage({ search: "  Nile  " });

      expect(postsRequests()).toEqual([["/posts?search=Nile&page=1"]]);
      expect(cards().map((card) => within(card).getByRole("heading", { level: 3 }).textContent)).toEqual([
        "Sunset in Aswan",
        "Three days in Luxor",
      ]);
      expect(screen.getByRole("heading", { level: 2, name: "Search results" })).toBeInTheDocument();
      expect(screen.getByText(RANKED_NOTE)).toBeInTheDocument();
      expect(screen.queryByText("Newest posts first.")).not.toBeInTheDocument();
      expect(within(cards()[1]).getByText(/By Mona Adel/)).toBeInTheDocument();
      expect(within(cards()[1]).getByText("9 Nov 2026")).toBeInTheDocument();
      expect(within(cards()[1]).getByText(LUXOR.excerpt)).toBeInTheDocument();
      expect(screen.getByRole("searchbox", { name: "Search posts" })).toHaveValue("Nile");
    });

    it("GEN-05: page links keep the search, and the search form sends no page", async () => {
      backend(page([LUXOR], { total: 12, page: 2, totalPages: 2 }));
      await renderPage({ search: "nile", page: "2" });

      expect(postsRequests()).toEqual([["/posts?search=nile&page=2"]]);
      const pages = screen.getByRole("navigation", { name: "Blog pages" });
      expect(within(pages).getByRole("link", { name: "Previous page" })).toHaveAttribute("href", "/blog?search=nile");
      const form = screen.getByRole("search", { name: "Search posts" }) as HTMLFormElement;
      expect([...new FormData(form).keys()]).toEqual(["search"]);
    });

    it("shows the active search as a removable filter", async () => {
      backend(page([LUXOR]));
      await renderPage({ search: "luxor", tag: "egypt" });
      expect(screen.getByRole("link", { name: "Remove search: luxor" })).toHaveAttribute("href", "/blog?tag=egypt");
    });
  });

  describe("empty states (GEN-04)", () => {
    it("shows 'No results' for a search with no matches, with Clear filters", async () => {
      backend(page([]));
      await renderPage({ search: "atlantis" });
      const empty = screen.getByRole("heading", { name: "No results" }).closest("[role=status]") as HTMLElement;
      expect(within(empty).getByRole("link", { name: "Clear filters" })).toHaveAttribute("href", "/blog");
      expect(screen.queryByRole("list", { name: /Search results/ })).not.toBeInTheDocument();
    });

    it("shows 'No results' for a tag with no matches, with Clear filters", async () => {
      backend(page([]));
      await renderPage({ tag: "antarctica" });
      expect(postsRequests()).toEqual([["/posts?tag=antarctica&page=1"]]);
      const empty = screen.getByRole("heading", { name: "No results" }).closest("[role=status]") as HTMLElement;
      expect(within(empty).getByRole("link", { name: "Clear filters" })).toHaveAttribute("href", "/blog");
    });

    it("shows 'No posts yet' without filters, and no link to write a post (/blog/new is not built yet)", async () => {
      backend(page([]));
      await renderPage();
      const empty = screen.getByRole("heading", { name: "No posts yet" }).closest("[role=status]") as HTMLElement;
      expect(within(empty).queryByRole("link")).not.toBeInTheDocument();
      expect(screen.queryByText("No results")).not.toBeInTheDocument();
    });
  });

  describe("tag filter (BLG-08)", () => {
    it("lists the tags from GET /api/tags with post counts, each a link to page 1 with that tag", async () => {
      backend(page([LUXOR], { total: 30, page: 3, totalPages: 3 }));
      await renderPage({ page: "3" });

      const tags = screen.getByRole("navigation", { name: "Filter by tag" });
      expect(within(tags).getByRole("link", { name: "egypt (7 posts)" })).toHaveAttribute("href", "/blog?tag=egypt");
      expect(within(tags).getByRole("link", { name: "history (2 posts)" })).toHaveAttribute("href", "/blog?tag=history");
    });

    it("keeps the search when a tag is chosen, and the backend gets both", async () => {
      backend(page([LUXOR]));
      await renderPage({ search: "luxor", tag: "Egypt" });

      expect(postsRequests()).toEqual([["/posts?search=luxor&tag=egypt&page=1"]]);
      const tags = screen.getByRole("navigation", { name: "Filter by tag" });
      expect(within(tags).getByRole("link", { name: "history (2 posts)" })).toHaveAttribute(
        "href",
        "/blog?search=luxor&tag=history",
      );
      const hidden = screen.getByRole("search").querySelector("input[type=hidden][name=tag]");
      expect(hidden).toHaveValue("egypt");
    });

    it("marks the active tag; choosing it again or 'Remove tag' removes it", async () => {
      backend(page([LUXOR]));
      await renderPage({ tag: "egypt", page: "2" });

      const active = within(screen.getByRole("navigation", { name: "Filter by tag" })).getByRole("link", {
        name: "egypt (7 posts)",
      });
      expect(active).toHaveAttribute("aria-current", "true");
      expect(active).toHaveAttribute("href", "/blog");
      expect(screen.getByRole("link", { name: "Remove tag: egypt" })).toHaveAttribute("href", "/blog");
    });

    it("says when more tags exist than the 10 shown", async () => {
      const ten = Array.from({ length: 10 }, (_, i) => ({ name: `tag${i}`, postsCount: 10 - i }));
      backend(page([LUXOR]), page(ten, { total: 14, totalPages: 2 }));
      await renderPage();
      expect(screen.getByText(/Showing the 10 most used of 14 tags/)).toBeInTheDocument();
    });

    it("still shows the posts when the tags cannot be loaded", async () => {
      backend(page([LUXOR]), new ApiError(500, "Could not load the tags"));
      await renderPage();
      expect(screen.getByText(/Tags are unavailable right now/)).toBeInTheDocument();
      expect(cards()).toHaveLength(1);
    });
  });

  describe("pagination (GEN-05)", () => {
    it("has no page controls when everything fits on one page", async () => {
      backend(page([LUXOR, ASWAN]));
      await renderPage();
      expect(screen.queryByRole("navigation", { name: "Blog pages" })).not.toBeInTheDocument();
    });

    it("asks for the URL's page and links Previous / Next to the neighbouring pages with the filters", async () => {
      backend(page([LUXOR], { total: 25, page: 2, totalPages: 3 }));
      await renderPage({ tag: "egypt", page: "2" });

      expect(postsRequests()).toEqual([["/posts?tag=egypt&page=2"]]);
      const pages = screen.getByRole("navigation", { name: "Blog pages" });
      expect(within(pages).getByRole("link", { name: "Previous page" })).toHaveAttribute("href", "/blog?tag=egypt");
      expect(within(pages).getByRole("link", { name: "Next page" })).toHaveAttribute("href", "/blog?tag=egypt&page=3");
      expect(within(pages).getByText("2")).toHaveAttribute("aria-current", "page");
    });

    it("shows an empty page past the end with a way back to the first page", async () => {
      backend(page([], { total: 12, page: 99, totalPages: 2 }));
      await renderPage({ page: "99" });

      expect(postsRequests()).toEqual([["/posts?page=99"]]);
      expect(screen.getByRole("heading", { name: "This page is empty" })).toBeInTheDocument();
      expect(screen.getByRole("link", { name: "Go to the first page" })).toHaveAttribute("href", "/blog");
      const pages = screen.getByRole("navigation", { name: "Blog pages" });
      expect(within(pages).getByRole("link", { name: "Previous page" })).toHaveAttribute("href", "/blog?page=2");
    });
  });

  describe("invalid parameters never crash and are never sent", () => {
    it.each([
      [{ page: "0" }, "/posts?page=1"],
      [{ page: "abc" }, "/posts?page=1"],
      [{ search: "   " }, "/posts?page=1"],
      [{ search: "" }, "/posts?page=1"],
      [{ tag: "  " }, "/posts?page=1"],
    ])("%p asks for %p", async (params, request) => {
      backend(page([LUXOR]));
      await renderPage(params);
      expect(postsRequests()).toEqual([[request]]);
      expect(cards()).toHaveLength(1);
    });

    it("leaves out a search over 100 characters and says why next to the search box", async () => {
      backend(page([LUXOR]));
      await renderPage({ search: "a".repeat(101), tag: "egypt" });

      expect(postsRequests()).toEqual([["/posts?tag=egypt&page=1"]]);
      expect(screen.getByRole("searchbox", { name: "Search posts" })).toHaveAccessibleDescription(
        /Search must be at most 100 characters/,
      );
      expect(cards()).toHaveLength(1);
    });

    it("leaves out a tag over 30 characters and says so", async () => {
      backend(page([LUXOR]));
      await renderPage({ tag: "t".repeat(31) });

      expect(postsRequests()).toEqual([["/posts?page=1"]]);
      expect(screen.getByRole("alert")).toHaveTextContent("Tag must be at most 30 characters. The tag filter was not applied.");
    });
  });

  describe("errors and loading (GEN-16)", () => {
    it("shows an error with Try again on a server error", async () => {
      backend(new ApiError(500, "Could not load the posts"));
      await renderPage({ tag: "egypt", page: "2" });

      const alert = screen.getByRole("alert");
      expect(within(alert).getByRole("heading", { name: "We couldn't load the posts" })).toBeInTheDocument();
      expect(within(alert).getByText("Could not load the posts")).toBeInTheDocument();
      expect(within(alert).getByRole("link", { name: "Try again" })).toHaveAttribute("href", "/blog?tag=egypt&page=2");
      expect(screen.queryByRole("list", { name: /Latest posts/ })).not.toBeInTheDocument();
      expect(screen.queryByText(/No posts yet|No results/)).not.toBeInTheDocument();
    });

    it("shows a friendly message when the backend cannot be reached", async () => {
      backend(new ApiError(0, "We couldn't reach the server. Check your connection and try again."));
      await renderPage();
      const alert = screen.getByRole("alert");
      expect(within(alert).getByText(/couldn't reach the server/)).toBeInTheDocument();
      expect(within(alert).getByRole("link", { name: "Try again" })).toHaveAttribute("href", "/blog");
    });

    it("shows a generic message for an unexpected error", async () => {
      backend(new TypeError("fetch failed"));
      await renderPage();
      expect(screen.getByText("Something went wrong. Please try again.")).toBeInTheDocument();
      expect(screen.queryByText(/fetch failed/)).not.toBeInTheDocument();
    });

    it("GEN-02: a 400 shows the backend's field message and a way to clear the filters", async () => {
      backend(new ApiError(400, "Validation failed", { search: ["Search cannot be empty"] }));
      await renderPage({ search: "x" });

      const alert = screen.getByRole("heading", { name: "We couldn't use these filters" }).closest("[role=alert]") as HTMLElement;
      expect(within(alert).getByText("Search cannot be empty")).toBeInTheDocument();
      expect(within(alert).getByRole("link", { name: "Clear filters" })).toHaveAttribute("href", "/blog");
      expect(screen.getByRole("searchbox", { name: "Search posts" })).toHaveAccessibleDescription(/Search cannot be empty/);
    });

    it("shows a loading state while the page loads", () => {
      render(<BlogLoading />);
      expect(screen.getByRole("status")).toHaveAttribute("aria-busy", "true");
      expect(screen.getByText("Loading posts…")).toBeInTheDocument();
    });
  });

  describe("rendering and access (PDF §9, roles Guest and User)", () => {
    it("is rendered on the server for every request (Dynamic SSR, no cache)", () => {
      expect(dynamic).toBe("force-dynamic");
    });

    it("loads through serverFetch (which forwards the login cookie) and renders for a guest without redirecting", async () => {
      const original = global.fetch;
      const fetchMock = jest.fn();
      global.fetch = fetchMock;
      try {
        backend(page([LUXOR]));
        // A redirect (next/navigation) would throw while rendering; a guest gets the list.
        await renderPage();
        expect(fetchMock).not.toHaveBeenCalled();
        expect(mockServerFetch).toHaveBeenCalledTimes(2);
        expect(screen.getByRole("heading", { level: 1, name: "Blog" })).toBeInTheDocument();
        expect(cards()).toHaveLength(1);
      } finally {
        global.fetch = original;
      }
    });
  });

  describe("accessibility", () => {
    it("has one h1, a search landmark, a labelled input and a polite live result count", async () => {
      backend(page([LUXOR, ASWAN], { total: 12, totalPages: 2 }));
      await renderPage();

      expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
      expect(screen.getByRole("search", { name: "Search posts" })).toBeInTheDocument();
      expect(screen.getByRole("searchbox", { name: "Search posts" })).toBeInTheDocument();
      const count = screen.getByText("12 posts found");
      expect(count).toHaveAttribute("role", "status");
      expect(count).toHaveAttribute("aria-live", "polite");
      expect(screen.getByRole("list", { name: "Latest posts" })).toBeInTheDocument();
      expect(screen.getByRole("list", { name: "Tags of Three days in Luxor" })).toBeInTheDocument();
    });
  });

  describe("content safety", () => {
    it("shows HTML or script in a title or excerpt as plain text", async () => {
      backend(page([{ ...LUXOR, title: "<script>alert('x')</script>", excerpt: "<b>bold</b><img src=x onerror=alert(1)>" }]));
      const { container } = await renderPage();

      expect(screen.getByRole("link", { name: "<script>alert('x')</script>" })).toBeInTheDocument();
      expect(screen.getByText("<b>bold</b><img src=x onerror=alert(1)>")).toBeInTheDocument();
      expect(container.querySelector("script")).toBeNull();
      expect(container.querySelector("b")).toBeNull();
      expect(container.querySelector("img[src=x]")).toBeNull();
    });
  });
});
