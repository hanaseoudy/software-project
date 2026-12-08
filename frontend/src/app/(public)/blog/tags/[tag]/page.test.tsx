import { render, screen, within } from "@testing-library/react";

import { ApiError } from "@/lib/api";
import { serverFetch } from "@/lib/api/server";

import BlogLoading from "../../loading";
import { PostCard } from "../../post-list";
import TagPage, { dynamic, generateMetadata } from "./page";
import type { TagPostSummary } from "./tag-posts";

jest.mock("@/lib/api/server", () => ({ serverFetch: jest.fn() }));
const mockServerFetch = serverFetch as jest.MockedFunction<typeof serverFetch>;

// The page must render BLG-1's own card, not a copy: the real PostCard, wrapped to count its uses.
jest.mock("../../post-list", () => {
  const actual = jest.requireActual("../../post-list");
  return { ...actual, PostCard: jest.fn(actual.PostCard) };
});
const mockPostCard = PostCard as jest.MockedFunction<typeof PostCard>;

const LUXOR: TagPostSummary = {
  id: "p1",
  title: "Three days in Luxor",
  author: "u1",
  tags: ["egypt", "history"],
  status: "published",
  likesCount: 3,
  commentsCount: 1,
  createdAt: "2026-11-09T12:00:00.000Z",
};
const ASWAN: TagPostSummary = {
  id: "p2",
  title: "Sunset in Aswan",
  author: "u2",
  tags: ["egypt"],
  status: "published",
  likesCount: 1,
  commentsCount: 0,
  createdAt: "2026-11-01T08:00:00.000Z",
};

const result = (items: TagPostSummary[], extra: Partial<{ total: number; page: number; totalPages: number }> = {}) => ({
  items,
  total: items.length,
  page: 1,
  pageSize: 10,
  totalPages: items.length > 0 ? 1 : 0,
  ...extra,
});

function backend(answer: unknown) {
  mockServerFetch.mockImplementation(async () => {
    if (answer instanceof Error) throw answer;
    return answer;
  });
}

/** `segment` is the [tag] param as Next.js passes it: percent-encoded. */
async function renderPage(segment: string, query: Record<string, string | string[]> = {}) {
  return render(await TagPage({ params: Promise.resolve({ tag: segment }), searchParams: Promise.resolve(query) }));
}

const cards = () => within(screen.getByRole("list", { name: "Latest posts" })).getAllByRole("article");

beforeEach(() => {
  mockServerFetch.mockReset();
  mockPostCard.mockClear();
});

describe("/blog/tags/[tag] (BLG-2: BLG-08 clickable tags, GEN-04, GEN-05)", () => {
  describe("posts with the tag (BLG-08)", () => {
    it("shows the tag in the heading and one card per returned post, in the backend's order", async () => {
      backend(result([LUXOR, ASWAN]));
      await renderPage("egypt");

      expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Posts tagged egypt");
      expect(cards().map((card) => within(card).getByRole("heading", { level: 3 }).textContent)).toEqual([
        "Three days in Luxor",
        "Sunset in Aswan",
      ]);
      expect(screen.getByText("2 posts with this tag. Newest posts first.")).toBeInTheDocument();
    });

    it("each card links to the post and its tags to their tag pages, and shows date and counts", async () => {
      backend(result([LUXOR, ASWAN]));
      await renderPage("egypt");
      const [luxor, aswan] = cards();

      expect(within(luxor).getByRole("link", { name: "Three days in Luxor" })).toHaveAttribute("href", "/blog/p1");
      expect(within(luxor).getByRole("link", { name: "Show posts tagged egypt" })).toHaveAttribute("href", "/blog/tags/egypt");
      expect(within(luxor).getByRole("link", { name: "Show posts tagged history" })).toHaveAttribute("href", "/blog/tags/history");
      expect(within(luxor).getByText("9 Nov 2026")).toHaveAttribute("dateTime", "2026-11-09T12:00:00.000Z");
      expect(within(luxor).getByText("3 likes")).toBeInTheDocument();
      expect(within(luxor).getByText("1 comment")).toBeInTheDocument();
      expect(within(aswan).getByRole("link", { name: "Sunset in Aswan" })).toHaveAttribute("href", "/blog/p2");
      expect(within(aswan).getByText("0 comments")).toBeInTheDocument();
    });

    it("shows only fields the endpoint returns: no author line, excerpt or photo slot", async () => {
      backend(result([LUXOR]));
      const { container } = await renderPage("egypt");

      expect(within(cards()[0]).queryByText(/^By /)).not.toBeInTheDocument();
      expect(within(cards()[0]).queryByText("u1")).not.toBeInTheDocument();
      expect(within(cards()[0]).queryByText("No photo")).not.toBeInTheDocument();
      expect(container.querySelector("img")).toBeNull();
    });
  });

  describe("request to GET /api/tags/:tag/posts", () => {
    it("asks for page 1 of the tag with serverFetch's defaults (no extra options)", async () => {
      backend(result([LUXOR]));
      await renderPage("egypt");
      expect(mockServerFetch.mock.calls).toEqual([["/tags/egypt/posts?page=1"]]);
    });

    it.each([
      ["new%20york", "new york", "/tags/new%20york/posts?page=1"],
      ["c%2B%2B", "c++", "/tags/c%2B%2B/posts?page=1"],
      ["a%2Fb", "a/b", "/tags/a%2Fb/posts?page=1"],
      ["100%25", "100%", "/tags/100%25/posts?page=1"],
      ["%C3%A9t%C3%A9", "été", "/tags/%C3%A9t%C3%A9/posts?page=1"],
      ["%D9%85%D8%B5%D8%B1", "مصر", "/tags/%D9%85%D8%B5%D8%B1/posts?page=1"],
    ])("segment %p is shown as %p and sent encoded exactly once (%p)", async (segment, text, request) => {
      backend(result([LUXOR]));
      await renderPage(segment);
      expect(mockServerFetch.mock.calls).toEqual([[request]]);
      expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(`Posts tagged ${text}`);
    });

    it("keeps a malformed escape as typed instead of crashing, and still encodes it once", async () => {
      backend(result([]));
      await renderPage("%");
      expect(mockServerFetch.mock.calls).toEqual([["/tags/%25/posts?page=1"]]);
      expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Posts tagged %");
    });

    it("links a tag chip with special characters to its tag page, encoded once", async () => {
      backend(result([{ ...LUXOR, tags: ["c++", "new york"] }]));
      await renderPage("c%2B%2B");
      expect(screen.getByRole("link", { name: "Show posts tagged c++" })).toHaveAttribute("href", "/blog/tags/c%2B%2B");
      expect(screen.getByRole("link", { name: "Show posts tagged new york" })).toHaveAttribute("href", "/blog/tags/new%20york");
    });
  });

  describe("pagination (GEN-05)", () => {
    it("has no page controls when everything fits on one page", async () => {
      backend(result([LUXOR, ASWAN]));
      await renderPage("egypt");
      expect(screen.queryByRole("navigation", { name: "Tag pages" })).not.toBeInTheDocument();
    });

    it("asks for the URL's page and links Previous / Next to the neighbouring pages of this tag", async () => {
      backend(result([LUXOR], { total: 25, page: 2, totalPages: 3 }));
      await renderPage("new%20york", { page: "2" });

      expect(mockServerFetch.mock.calls).toEqual([["/tags/new%20york/posts?page=2"]]);
      const pages = screen.getByRole("navigation", { name: "Tag pages" });
      expect(within(pages).getByRole("link", { name: "Previous page" })).toHaveAttribute("href", "/blog/tags/new%20york");
      expect(within(pages).getByRole("link", { name: "Next page" })).toHaveAttribute("href", "/blog/tags/new%20york?page=3");
      expect(within(pages).getByText("2")).toHaveAttribute("aria-current", "page");
    });

    it.each([["0"], ["abc"], ["-1"], ["2.5"], [["3", "4"]]])("an invalid page %p never crashes and asks for page 1", async (value) => {
      backend(result([LUXOR]));
      await renderPage("egypt", { page: value });
      const expected = Array.isArray(value) ? "/tags/egypt/posts?page=3" : "/tags/egypt/posts?page=1";
      expect(mockServerFetch.mock.calls).toEqual([[expected]]);
      expect(cards()).toHaveLength(1);
    });

    it("shows an empty page past the end with a way back to the first page of the tag", async () => {
      backend(result([], { total: 12, page: 99, totalPages: 2 }));
      await renderPage("egypt", { page: "99" });

      expect(mockServerFetch.mock.calls).toEqual([["/tags/egypt/posts?page=99"]]);
      expect(screen.getByRole("heading", { name: "This page is empty" })).toBeInTheDocument();
      expect(screen.getByRole("link", { name: "Go to the first page" })).toHaveAttribute("href", "/blog/tags/egypt");
      const pages = screen.getByRole("navigation", { name: "Tag pages" });
      expect(within(pages).getByRole("link", { name: "Previous page" })).toHaveAttribute("href", "/blog/tags/egypt?page=2");
      expect(screen.queryByText("No posts with this tag yet")).not.toBeInTheDocument();
    });
  });

  describe("empty state (GEN-04): an unknown tag is a 200 with no posts", () => {
    it("says there are no posts with this tag yet and links back to /blog", async () => {
      backend(result([]));
      await renderPage("atlantis");

      const empty = screen.getByRole("heading", { name: "No posts with this tag yet" }).closest("[role=status]") as HTMLElement;
      expect(within(empty).getByRole("link", { name: "Browse all posts" })).toHaveAttribute("href", "/blog");
      expect(screen.queryByRole("list", { name: "Latest posts" })).not.toBeInTheDocument();
      expect(screen.queryByRole("navigation", { name: "Tag pages" })).not.toBeInTheDocument();
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    });
  });

  describe("errors and loading (GEN-16)", () => {
    it("shows an error with Try again (this tag and page) on a server error", async () => {
      backend(new ApiError(500, "Could not load the posts"));
      await renderPage("new%20york", { page: "2" });

      const alert = screen.getByRole("alert");
      expect(within(alert).getByRole("heading", { name: "We couldn't load the posts" })).toBeInTheDocument();
      expect(within(alert).getByText("Could not load the posts")).toBeInTheDocument();
      expect(within(alert).getByRole("link", { name: "Try again" })).toHaveAttribute("href", "/blog/tags/new%20york?page=2");
      expect(screen.queryByRole("list", { name: "Latest posts" })).not.toBeInTheDocument();
      expect(screen.queryByText("No posts with this tag yet")).not.toBeInTheDocument();
    });

    it("shows a friendly message when the backend cannot be reached", async () => {
      backend(new ApiError(0, "We couldn't reach the server. Check your connection and try again."));
      await renderPage("egypt");
      const alert = screen.getByRole("alert");
      expect(within(alert).getByText(/couldn't reach the server/)).toBeInTheDocument();
      expect(within(alert).getByRole("link", { name: "Try again" })).toHaveAttribute("href", "/blog/tags/egypt");
    });

    it("shows a generic message for an unexpected error, never the raw error", async () => {
      backend(new TypeError("fetch failed"));
      await renderPage("egypt");
      expect(screen.getByText("Something went wrong. Please try again.")).toBeInTheDocument();
      expect(screen.queryByText(/fetch failed/)).not.toBeInTheDocument();
    });

    it("treats a 404 as an error with Try again, not as 'no posts' (the endpoint answers an unknown tag with 200)", async () => {
      backend(new ApiError(404, "Cannot GET /api/tags/egypt/posts"));
      await renderPage("egypt");
      expect(screen.getByRole("heading", { name: "We couldn't load the posts" })).toBeInTheDocument();
      expect(screen.getByRole("link", { name: "Try again" })).toHaveAttribute("href", "/blog/tags/egypt");
      expect(screen.queryByText("No posts with this tag yet")).not.toBeInTheDocument();
    });

    it("GEN-02: a 400 shows the backend's field message and a way back to all posts", async () => {
      backend(new ApiError(400, "Validation failed", { tag: ["Tag must be at most 30 characters"] }));
      await renderPage("t".repeat(31));

      const alert = screen.getByRole("alert");
      expect(within(alert).getByRole("heading", { name: "We couldn't use this tag" })).toBeInTheDocument();
      expect(within(alert).getByText("Tag must be at most 30 characters")).toBeInTheDocument();
      expect(within(alert).getByRole("link", { name: "Browse all posts" })).toHaveAttribute("href", "/blog");
    });

    it("sends a tag over 30 characters to the backend instead of checking it itself", async () => {
      backend(result([]));
      await renderPage("t".repeat(31));
      expect(mockServerFetch.mock.calls).toEqual([[`/tags/${"t".repeat(31)}/posts?page=1`]]);
    });

    it("uses the shared /blog loading state, which wraps this nested route", () => {
      render(<BlogLoading />);
      expect(screen.getByRole("status")).toHaveAttribute("aria-busy", "true");
      expect(screen.getByText("Loading posts…")).toBeInTheDocument();
    });
  });

  describe("rendering and access (PDF §9, roles Guest and User)", () => {
    it("is rendered on the server for every request (Dynamic SSR, no cache)", () => {
      expect(dynamic).toBe("force-dynamic");
    });

    it("loads through serverFetch only and renders for a guest without redirecting", async () => {
      const original = global.fetch;
      const fetchMock = jest.fn();
      global.fetch = fetchMock;
      try {
        backend(result([LUXOR]));
        // A redirect (next/navigation) would throw while rendering; a guest gets the list.
        await renderPage("egypt");
        expect(fetchMock).not.toHaveBeenCalled();
        expect(mockServerFetch).toHaveBeenCalledTimes(1);
        expect(cards()).toHaveLength(1);
      } finally {
        global.fetch = original;
      }
    });

    it("has a title and description naming the decoded tag", async () => {
      await expect(generateMetadata({ params: Promise.resolve({ tag: "new%20york" }), searchParams: Promise.resolve({}) })).resolves.toEqual({
        title: "Posts tagged new york",
        description: "Published travel stories tagged new york.",
      });
    });
  });

  describe("accessibility", () => {
    it("has one h1, a labelled list of posts, an 'All posts' link and descriptive, unique link names", async () => {
      backend(result([LUXOR, ASWAN], { total: 12, totalPages: 2 }));
      await renderPage("egypt");

      expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
      const list = screen.getByRole("list", { name: "Latest posts" });
      expect([...list.children].map((child) => child.tagName)).toEqual(["LI", "LI"]);
      expect(screen.getByRole("list", { name: "Tags of Three days in Luxor" })).toBeInTheDocument();
      expect(screen.getByRole("link", { name: "All posts" })).toHaveAttribute("href", "/blog");

      // Links with the same name lead to the same place (a tag chip repeated on two cards).
      const targets = new Map<string, string>();
      for (const link of screen.getAllByRole("link")) {
        const name = link.getAttribute("aria-label") ?? link.textContent ?? "";
        expect(name.trim()).not.toBe("");
        const href = link.getAttribute("href") ?? "";
        expect(targets.get(name) ?? href).toBe(href);
        targets.set(name, href);
      }
    });
  });

  describe("content safety", () => {
    it("shows HTML or script in the tag and a post title as plain text", async () => {
      backend(result([{ ...LUXOR, title: "<img src=x onerror=alert(1)>", tags: ["<b>bold</b>"] }]));
      const { container } = await renderPage("%3Cscript%3Ealert(1)%3C%2Fscript%3E");

      expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Posts tagged <script>alert(1)</script>");
      expect(screen.getByRole("link", { name: "<img src=x onerror=alert(1)>" })).toBeInTheDocument();
      expect(screen.getByRole("link", { name: "Show posts tagged <b>bold</b>" })).toBeInTheDocument();
      expect(container.querySelector("script")).toBeNull();
      expect(container.querySelector("img")).toBeNull();
      expect(container.querySelector("b")).toBeNull();
    });
  });

  describe("reuses BLG-1's post card", () => {
    it("renders every post with PostCard from /blog's post-list, given only the endpoint's fields", async () => {
      backend(result([LUXOR, ASWAN]));
      await renderPage("egypt");

      expect(mockPostCard).toHaveBeenCalledTimes(2);
      expect(mockPostCard.mock.calls[0][0].post).toEqual({
        id: "p1",
        title: "Three days in Luxor",
        createdAt: "2026-11-09T12:00:00.000Z",
        tags: ["egypt", "history"],
        likesCount: 3,
        commentsCount: 1,
      });
    });

    it("keeps the card's default tag links on /blog's tag filter when no tagHref is given", () => {
      render(<PostCard post={{ id: "p1", title: "T", createdAt: LUXOR.createdAt, tags: ["egypt"], likesCount: 0, commentsCount: 0 }} />);
      expect(screen.getByRole("link", { name: "Show posts tagged egypt" })).toHaveAttribute("href", "/blog?tag=egypt");
    });
  });
});
