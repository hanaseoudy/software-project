import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { notFound } from "next/navigation";

import { ApiError, apiFetch } from "@/lib/api";

import { PostCard } from "../../blog/post-list";
import type { BlogPostSummary } from "../../blog/blog-query";
import { getAuthorPage, type AuthorItinerary, type AuthorPage } from "./author-api";
import * as pageModule from "./page";

const { default: AuthorProfilePage, generateMetadata, revalidate } = pageModule;

const NOT_FOUND = new Error("NEXT_NOT_FOUND");
jest.mock("next/navigation", () => ({ notFound: jest.fn(() => { throw NOT_FOUND; }) }));
// The static page must not read cookies or headers: any call would be recorded here.
const cookies = jest.fn();
const headers = jest.fn();
jest.mock("next/headers", () => ({ cookies: () => cookies(), headers: () => headers() }));
jest.mock("@/lib/api", () => {
  const actual = jest.requireActual("@/lib/api");
  return { ...actual, apiFetch: jest.fn() };
});
jest.mock("./author-api", () => {
  const actual = jest.requireActual("./author-api");
  return { ...actual, getAuthorPage: jest.fn() };
});
// The page must render BLG-1's own card, not a copy: the real PostCard, wrapped to count its uses.
jest.mock("../../blog/post-list", () => {
  const actual = jest.requireActual("../../blog/post-list");
  return { ...actual, PostCard: jest.fn(actual.PostCard) };
});
const mockAuthor = getAuthorPage as jest.MockedFunction<typeof getAuthorPage>;
const mockApiFetch = apiFetch as jest.MockedFunction<typeof apiFetch>;
const mockPostCard = PostCard as jest.MockedFunction<typeof PostCard>;
const mockNotFound = notFound as jest.MockedFunction<typeof notFound>;

const post = (id: string, title: string, extra: Partial<BlogPostSummary> = {}): BlogPostSummary => ({
  id,
  title,
  author: { id: "a1", name: "Mona Adel" },
  createdAt: "2026-11-09T12:00:00.000Z",
  excerpt: `About ${title}`,
  tags: ["egypt"],
  images: [],
  likesCount: 3,
  commentsCount: 1,
  ...extra,
});
const LUXOR = post("p1", "Three days in Luxor", { tags: ["egypt", "history"] });
const ASWAN = post("p2", "Sunset in Aswan", { tags: [] });
const NILE: AuthorItinerary = {
  id: "i1",
  title: "A week in Upper Egypt",
  countries: ["EG"],
  startDate: "2027-02-10",
  updatedAt: "2026-11-10T09:30:00.000Z",
};
const LEVANT: AuthorItinerary = { ...NILE, id: "i2", title: "Petra and Amman", countries: ["JO", "EG"], startDate: "2027-04-01" };

const postsPage = (items: BlogPostSummary[], extra: Partial<{ total: number; page: number; totalPages: number }> = {}) => ({
  items,
  total: items.length,
  page: 1,
  pageSize: 10,
  totalPages: items.length > 0 ? 1 : 0,
  ...extra,
});

function author(extra: Partial<AuthorPage> = {}): AuthorPage {
  return {
    authorId: "a1",
    name: "Mona Adel",
    joinDate: "2026-10-01T08:00:00.000Z",
    posts: postsPage([LUXOR, ASWAN]),
    publicItineraries: [NILE, LEVANT],
    ...extra,
  };
}

async function renderPage(id = "a1") {
  return render(await AuthorProfilePage({ params: Promise.resolve({ id }) }));
}

const postsList = () => screen.getByRole("list", { name: "Published posts" });
const postTitles = () => within(postsList()).getAllByRole("heading", { level: 3 }).map((heading) => heading.textContent);

beforeEach(() => {
  mockAuthor.mockReset();
  mockApiFetch.mockReset();
  mockPostCard.mockClear();
  mockNotFound.mockClear();
  cookies.mockReset();
  headers.mockReset();
});

describe("/authors/[id] public author page (BLG-12: name, join date, published posts, public itineraries)", () => {
  describe("populated page", () => {
    it("shows the author's name as the h1 and the join date", async () => {
      mockAuthor.mockResolvedValue(author());
      await renderPage();

      expect(mockAuthor).toHaveBeenCalledWith("a1");
      expect(screen.getByRole("heading", { level: 1, name: "Mona Adel" })).toBeInTheDocument();
      expect(screen.getByText("1 Oct 2026")).toHaveAttribute("dateTime", "2026-10-01T08:00:00.000Z");
      expect(screen.getByText("1 Oct 2026").closest("p")).toHaveTextContent("Joined 1 Oct 2026");
    });

    it("lists the published posts with BLG-1's card, linking to each post and its tag pages", async () => {
      mockAuthor.mockResolvedValue(author());
      await renderPage();

      expect(postTitles()).toEqual(["Three days in Luxor", "Sunset in Aswan"]);
      const [luxor] = within(postsList()).getAllByRole("article");
      expect(within(luxor).getByRole("link", { name: "Three days in Luxor" })).toHaveAttribute("href", "/blog/p1");
      expect(within(luxor).getByRole("link", { name: "Show posts tagged history" })).toHaveAttribute("href", "/blog/tags/history");
      expect(within(luxor).getByText("About Three days in Luxor")).toBeInTheDocument();
      expect(screen.getByText("2 posts, newest first.")).toBeInTheDocument();
    });

    it("ITN-20: lists the public itineraries with title (link to /explore/[id]), start date and countries", async () => {
      mockAuthor.mockResolvedValue(author());
      await renderPage();

      const list = screen.getByRole("list", { name: "Public itineraries" });
      const [nile, levant] = within(list).getAllByRole("listitem");
      expect(within(nile).getByRole("link", { name: "A week in Upper Egypt" })).toHaveAttribute("href", "/explore/i1");
      expect(within(nile).getByText("10 Feb 2027")).toHaveAttribute("dateTime", "2027-02-10");
      expect(within(nile).getByText("Countries: Egypt")).toBeInTheDocument();
      expect(within(levant).getByRole("link", { name: "Petra and Amman" })).toHaveAttribute("href", "/explore/i2");
      expect(within(levant).getByText("Countries: Jordan, Egypt")).toBeInTheDocument();
    });

    it("has a title and description built from the author's name", async () => {
      mockAuthor.mockResolvedValue(author());
      await expect(generateMetadata({ params: Promise.resolve({ id: "a1" }) })).resolves.toEqual({
        title: "Mona Adel",
        description: "Travel stories and public itineraries by Mona Adel.",
      });
    });
  });

  describe("itinerary countries by name (review fix: names instead of codes)", () => {
    const itineraryCard = () => within(screen.getByRole("list", { name: "Public itineraries" })).getByRole("listitem");

    it("shows names for known codes, lowercase included, in the endpoint's order, and never a raw known code", async () => {
      mockAuthor.mockResolvedValue(author({ publicItineraries: [{ ...NILE, countries: ["US", "fr", "EG", "AE"] }] }));
      await renderPage();

      expect(within(itineraryCard()).getByText("Countries: United States, France, Egypt, United Arab Emirates")).toBeInTheDocument();
      expect(itineraryCard()).not.toHaveTextContent(/\b(US|fr|EG|AE)\b/);
    });

    it("an unknown or malformed code is shown as its code text, never 'undefined' or an empty name", async () => {
      mockAuthor.mockResolvedValue(author({ publicItineraries: [{ ...NILE, countries: ["EG", "XX", "E1", " eg "] }] }));
      await renderPage();

      expect(within(itineraryCard()).getByText("Countries: Egypt, XX, E1, Egypt")).toBeInTheDocument();
      expect(itineraryCard()).not.toHaveTextContent(/undefined|, ,/);
    });

    it.each([
      ["no countries", []],
      ["only blank codes", ["", "  "]],
    ])("%s: no Countries line", async (_case, countries) => {
      mockAuthor.mockResolvedValue(author({ publicItineraries: [{ ...NILE, countries }] }));
      await renderPage();

      expect(within(itineraryCard()).getByRole("link", { name: "A week in Upper Egypt" })).toBeInTheDocument();
      expect(itineraryCard()).not.toHaveTextContent("Countries");
    });

    it("gives the same text whatever the browser language, and requests no country data", async () => {
      const fetchSpy = jest.fn();
      const originalFetch = global.fetch;
      global.fetch = fetchSpy as unknown as typeof fetch;
      const language = jest.spyOn(window.navigator, "language", "get");
      try {
        mockAuthor.mockResolvedValue(author());
        language.mockReturnValue("en-US");
        const first = await renderPage();
        const english = screen.getByRole("list", { name: "Public itineraries" }).textContent;
        first.unmount();

        language.mockReturnValue("fr-FR");
        await renderPage();
        const french = screen.getByRole("list", { name: "Public itineraries" }).textContent;

        expect(french).toBe(english);
        expect(french).toContain("Countries: Jordan, Egypt");
        expect(fetchSpy).not.toHaveBeenCalled();
        expect(mockApiFetch).not.toHaveBeenCalled();
      } finally {
        language.mockRestore();
        global.fetch = originalFetch;
      }
    });

    it("the page's title and description name no countries (only the author)", async () => {
      mockAuthor.mockResolvedValue(author());
      const metadata = await generateMetadata({ params: Promise.resolve({ id: "a1" }) });
      expect(JSON.stringify(metadata)).not.toMatch(/\b(EG|JO)\b|Egypt|Jordan/);
    });
  });

  describe("missing dates (review fix: no empty 'Starts' or 'Joined' line)", () => {
    it("an itinerary whose start date the backend sends as '' has no Starts line; its title and countries stay", async () => {
      mockAuthor.mockResolvedValue(author({ publicItineraries: [{ ...NILE, startDate: "" }] }));
      const { container } = await renderPage();

      const card = within(screen.getByRole("list", { name: "Public itineraries" })).getByRole("listitem");
      expect(card).not.toHaveTextContent("Starts");
      expect(within(card).getByRole("link", { name: "A week in Upper Egypt" })).toBeInTheDocument();
      expect(within(card).getByText("Countries: Egypt")).toBeInTheDocument();
      expect(container.querySelector('time[datetime=""]')).toBeNull();
    });

    it.each([
      ["empty", ""],
      ["not a date", "not-a-date"],
      ["missing", null as unknown as string],
    ])("a join date that is %s shows no Joined line and never a made-up date", async (_case, joinDate) => {
      mockAuthor.mockResolvedValue(author({ joinDate }));
      await renderPage();

      expect(screen.getByRole("heading", { level: 1, name: "Mona Adel" })).toBeInTheDocument();
      expect(screen.queryByText(/Joined/)).not.toBeInTheDocument();
      expect(screen.queryByText(/1970/)).not.toBeInTheDocument();
    });
  });

  describe("empty sections (GEN-04)", () => {
    it("no published posts: a friendly message with a link to the blog; itineraries still shown", async () => {
      mockAuthor.mockResolvedValue(author({ posts: postsPage([]) }));
      await renderPage();

      const empty = screen.getByRole("heading", { level: 3, name: "No published posts yet" }).closest("[role=status]") as HTMLElement;
      expect(within(empty).getByRole("link", { name: "Browse the blog" })).toHaveAttribute("href", "/blog");
      expect(screen.queryByRole("list", { name: "Published posts" })).not.toBeInTheDocument();
      expect(screen.getByRole("list", { name: "Public itineraries" })).toBeInTheDocument();
      expect(screen.queryByText("No public itineraries yet")).not.toBeInTheDocument();
    });

    it("no public itineraries: a friendly message; posts still shown", async () => {
      mockAuthor.mockResolvedValue(author({ publicItineraries: [] }));
      await renderPage();

      expect(screen.getByRole("heading", { level: 3, name: "No public itineraries yet" })).toBeInTheDocument();
      expect(screen.queryByRole("list", { name: "Public itineraries" })).not.toBeInTheDocument();
      expect(postTitles()).toHaveLength(2);
      expect(screen.queryByText("No published posts yet")).not.toBeInTheDocument();
    });

    it("both empty: both messages, and the name and join date are still shown", async () => {
      mockAuthor.mockResolvedValue(author({ posts: postsPage([]), publicItineraries: [] }));
      await renderPage();

      expect(screen.getByRole("heading", { level: 1, name: "Mona Adel" })).toBeInTheDocument();
      expect(screen.getByText("No published posts yet")).toBeInTheDocument();
      expect(screen.getByText("No public itineraries yet")).toBeInTheDocument();
      expect(screen.queryByText(/newest first/)).not.toBeInTheDocument();
    });
  });

  describe("not found (the backend's 404 and 400)", () => {
    it.each([
      ["an unknown author", 404],
      ["ACC-12: a deactivated author (the backend answers 404)", 404],
      ["a staff account (the backend answers 404)", 404],
    ])("%s shows the not-found page and none of the author's content", async (_case, status) => {
      mockAuthor.mockRejectedValue(new ApiError(status, "Author not found"));
      await expect(renderPage()).rejects.toBe(NOT_FOUND);
      expect(mockNotFound).toHaveBeenCalledTimes(1);
      expect(mockPostCard).not.toHaveBeenCalled();
    });

    it("an invalid id (400) is the same as an author that is not there", async () => {
      mockAuthor.mockRejectedValue(new ApiError(400, "Validation failed", { id: ["Author id must be a valid id"] }));
      await expect(renderPage("not-an-id")).rejects.toBe(NOT_FOUND);
      expect(mockAuthor).toHaveBeenCalledWith("not-an-id");
      expect(mockNotFound).toHaveBeenCalledTimes(1);
    });

    it("the title of a missing author's page names no one", async () => {
      mockAuthor.mockRejectedValue(new ApiError(404, "Author not found"));
      await expect(generateMetadata({ params: Promise.resolve({ id: "a1" }) })).resolves.toEqual({ title: "Author" });
    });
  });

  describe("errors (GEN-16)", () => {
    it("a server error shows an error state with a way back to the blog, not the not-found page", async () => {
      mockAuthor.mockRejectedValue(new ApiError(500, "Could not load the author page"));
      await renderPage();

      const alert = screen.getByRole("alert");
      expect(within(alert).getByRole("heading", { name: "We couldn't load this author" })).toBeInTheDocument();
      expect(within(alert).getByText("Could not load the author page")).toBeInTheDocument();
      expect(within(alert).getByRole("link", { name: "Back to the blog" })).toHaveAttribute("href", "/blog");
      expect(mockNotFound).not.toHaveBeenCalled();
      expect(screen.queryByRole("heading", { level: 1 })).not.toBeInTheDocument();
    });

    it("an unreachable backend shows the friendly network message", async () => {
      mockAuthor.mockRejectedValue(new ApiError(0, "We couldn't reach the server. Check your connection and try again."));
      await renderPage();
      expect(within(screen.getByRole("alert")).getByText(/couldn't reach the server/)).toBeInTheDocument();
    });

    it("an unexpected error shows a generic message, never the raw error", async () => {
      mockAuthor.mockRejectedValue(new TypeError("fetch failed"));
      await renderPage();
      expect(screen.getByText("Something went wrong. Please try again.")).toBeInTheDocument();
      expect(screen.queryByText(/fetch failed/)).not.toBeInTheDocument();
    });
  });

  describe("static page (PDF §9 'Public author page': ISR / static), public for guests", () => {
    it("is cached and refreshed at most every minute, like /blog/[id], and is not forced dynamic", () => {
      expect(revalidate).toBe(60);
      expect(pageModule).not.toHaveProperty("dynamic");
      return expect(pageModule.generateStaticParams()).resolves.toEqual([]);
    });

    it("renders without reading cookies or headers, without a login and without a browser request", async () => {
      mockAuthor.mockResolvedValue(author());
      await renderPage();
      expect(cookies).not.toHaveBeenCalled();
      expect(headers).not.toHaveBeenCalled();
      expect(mockApiFetch).not.toHaveBeenCalled();
      expect(screen.getByRole("heading", { level: 1, name: "Mona Adel" })).toBeInTheDocument();
    });
  });

  describe("pages of posts (GEN-05), loaded in the browser so the page stays static", () => {
    const PAGE_2 = [post("p11", "Eleventh post"), post("p12", "Twelfth post")];

    it("has no page controls and no extra live region when all posts fit on one page", async () => {
      mockAuthor.mockResolvedValue(author());
      await renderPage();
      expect(screen.queryByRole("navigation", { name: "Post pages" })).not.toBeInTheDocument();
      expect(document.querySelector("[aria-live]")).toBeNull();
    });

    it("Next asks for GET /api/authors/<id>?page=2, shows it, announces it and moves focus to the heading", async () => {
      const first = postsPage([LUXOR, ASWAN], { total: 12, totalPages: 2 });
      const snapshot = JSON.parse(JSON.stringify(first));
      mockAuthor.mockResolvedValue(author({ authorId: "a 1", posts: first }));
      mockApiFetch.mockResolvedValue(author({ posts: postsPage(PAGE_2, { total: 12, page: 2, totalPages: 2 }) }));
      await renderPage();

      fireEvent.click(within(screen.getByRole("navigation", { name: "Post pages" })).getByRole("button", { name: "Next page" }));

      await waitFor(() => expect(postTitles()).toEqual(["Eleventh post", "Twelfth post"]));
      expect(mockApiFetch.mock.calls).toEqual([["/authors/a%201?page=2"]]);
      expect(screen.getByText("Showing page 2 of 2")).toHaveAttribute("aria-live", "polite");
      expect(screen.getByRole("heading", { level: 2, name: "Published posts" })).toHaveFocus();
      expect(first).toEqual(snapshot);
    });

    it("going back to page 1 shows the server-rendered first page again without a request", async () => {
      mockAuthor.mockResolvedValue(author({ posts: postsPage([LUXOR, ASWAN], { total: 12, totalPages: 2 }) }));
      mockApiFetch.mockResolvedValue(author({ posts: postsPage(PAGE_2, { total: 12, page: 2, totalPages: 2 }) }));
      await renderPage();
      const pages = () => screen.getByRole("navigation", { name: "Post pages" });

      fireEvent.click(within(pages()).getByRole("button", { name: "Next page" }));
      await waitFor(() => expect(postTitles()).toEqual(["Eleventh post", "Twelfth post"]));
      fireEvent.click(within(pages()).getByRole("button", { name: "Previous page" }));

      await waitFor(() => expect(postTitles()).toEqual(["Three days in Luxor", "Sunset in Aswan"]));
      expect(mockApiFetch).toHaveBeenCalledTimes(1);
    });

    it("shows a loading state and disables the page buttons while the page loads", async () => {
      let resolve: (value: AuthorPage) => void = () => undefined;
      mockAuthor.mockResolvedValue(author({ posts: postsPage([LUXOR], { total: 25, totalPages: 3 }) }));
      mockApiFetch.mockReturnValue(new Promise<AuthorPage>((done) => (resolve = done)) as ReturnType<typeof apiFetch>);
      await renderPage();

      fireEvent.click(within(screen.getByRole("navigation", { name: "Post pages" })).getByRole("button", { name: "Page 3" }));

      expect(await screen.findByText("Loading page 3…")).toBeInTheDocument();
      expect(within(screen.getByRole("navigation", { name: "Post pages" })).getByRole("button", { name: "Next page" })).toBeDisabled();
      await act(async () => resolve(author({ posts: postsPage([ASWAN], { total: 25, page: 3, totalPages: 3 }) })));
      expect(postTitles()).toEqual(["Sunset in Aswan"]);
      expect(mockApiFetch.mock.calls).toEqual([["/authors/a1?page=3"]]);
    });

    it("an error on a page switch shows the backend's message with Try again, which asks for the same page", async () => {
      mockAuthor.mockResolvedValue(author({ posts: postsPage([LUXOR], { total: 12, totalPages: 2 }) }));
      mockApiFetch
        .mockRejectedValueOnce(new ApiError(500, "Could not load the author page"))
        .mockResolvedValueOnce(author({ posts: postsPage(PAGE_2, { total: 12, page: 2, totalPages: 2 }) }));
      await renderPage();

      fireEvent.click(within(screen.getByRole("navigation", { name: "Post pages" })).getByRole("button", { name: "Next page" }));
      const alert = await screen.findByRole("alert");
      expect(within(alert).getByRole("heading", { name: "We couldn't load these posts" })).toBeInTheDocument();
      expect(within(alert).getByText("Could not load the author page")).toBeInTheDocument();
      expect(screen.queryByRole("list", { name: "Published posts" })).not.toBeInTheDocument();
      expect(screen.getByRole("heading", { level: 1, name: "Mona Adel" })).toBeInTheDocument();

      fireEvent.click(within(alert).getByRole("button", { name: "Try again" }));
      await waitFor(() => expect(postTitles()).toEqual(["Eleventh post", "Twelfth post"]));
      expect(mockApiFetch.mock.calls).toEqual([["/authors/a1?page=2"], ["/authors/a1?page=2"]]);
    });
  });

  describe("privacy", () => {
    it("shows no private field even if the response contained one", async () => {
      const leaky = { ...author(), email: "mona@example.test", role: "user", phone: "+20 100 000 0000" } as AuthorPage;
      mockAuthor.mockResolvedValue(leaky);
      const { container } = await renderPage();

      expect(container).not.toHaveTextContent("mona@example.test");
      expect(container).not.toHaveTextContent("+20 100 000 0000");
      expect(container).not.toHaveTextContent(/\brole\b/i);
    });
  });

  describe("accessibility", () => {
    it("has one h1, an h2 per section, labelled lists and unique, descriptive link names", async () => {
      mockAuthor.mockResolvedValue(author());
      await renderPage();

      expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
      expect(screen.getAllByRole("heading", { level: 2 }).map((heading) => heading.textContent)).toEqual([
        "Published posts",
        "Public itineraries",
      ]);
      expect([...postsList().children].map((child) => child.tagName)).toEqual(["LI", "LI"]);
      expect(within(screen.getByRole("list", { name: "Public itineraries" })).getAllByRole("listitem")).toHaveLength(2);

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
    it("shows HTML or script in the name, a post title and an itinerary title as plain text", async () => {
      mockAuthor.mockResolvedValue(
        author({
          name: "<script>alert(1)</script>",
          posts: postsPage([post("p1", "<b>bold</b>")]),
          publicItineraries: [{ ...NILE, title: "<img src=x onerror=alert(1)>" }],
        }),
      );
      const { container } = await renderPage();

      expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("<script>alert(1)</script>");
      expect(screen.getByRole("link", { name: "<b>bold</b>" })).toBeInTheDocument();
      expect(screen.getByRole("link", { name: "<img src=x onerror=alert(1)>" })).toBeInTheDocument();
      expect(container.querySelector("script")).toBeNull();
      expect(container.querySelector("b")).toBeNull();
      expect(container.querySelector("img")).toBeNull();
    });
  });

  describe("reuses BLG-1's post card", () => {
    it("renders every post with PostCard from /blog's post-list, given the endpoint's post as it is", async () => {
      mockAuthor.mockResolvedValue(author());
      await renderPage();
      expect(mockPostCard).toHaveBeenCalledTimes(2);
      expect(mockPostCard.mock.calls.map(([props]) => props.post)).toEqual([LUXOR, ASWAN]);
    });
  });
});
