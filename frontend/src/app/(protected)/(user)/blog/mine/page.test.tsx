import { render, screen, within } from "@testing-library/react";
import { use, type ReactNode } from "react";

import { ApiError } from "@/lib/api";
import { serverFetch } from "@/lib/api/server";

import type { MyPostsList as RealMyPostsList } from "./my-posts-list";
import MyPostsPage, { dynamic, metadata } from "./page";

jest.mock("@/lib/api/server", () => ({ serverFetch: jest.fn() }));
jest.mock("@/components/auth", () => ({ SessionRecovery: () => <p>session recovery</p> }));

const mockServerFetch = serverFetch as jest.MockedFunction<typeof serverFetch>;

// The list is an async Server Component with its own tests (my-posts-list.test.tsx).
// By default it only reports the page it was asked to show, or suspends like a list that
// is loading. withRealList() renders the real list first (serverFetch mocked), so a test
// can check the page header next to a real populated, empty or error list.
let suspendList = false;
let realList: ReactNode = null;
const never = new Promise<never>(() => {});
jest.mock("./my-posts-list", () => ({
  MyPostsList: ({ page }: { page: number }) => {
    if (suspendList) use(never);
    return realList ?? <p>list page {page}</p>;
  },
}));

// One item of GET /api/posts/mine (backend MyPostSummaryDto), fictional data.
const post = (id: string) => ({
  id,
  title: `Post ${id}`,
  status: "published",
  createdAt: "2026-11-09T12:00:00.000Z",
  likesCount: 0,
  commentsCount: 0,
  hidden: false,
});
// The backend's GEN-05 page shape.
const postsPage = (count: number, page: number, total: number) => ({
  items: Array.from({ length: count }, (_, i) => post(`p${page}-${i}`)),
  total,
  page,
  pageSize: 10,
  totalPages: Math.ceil(total / 10),
});

async function withRealList(answer: unknown, page: number) {
  mockServerFetch.mockImplementation(async () => {
    if (answer instanceof Error) throw answer;
    return answer as never;
  });
  const { MyPostsList } = jest.requireActual<{ MyPostsList: typeof RealMyPostsList }>("./my-posts-list");
  realList = await MyPostsList({ page });
}

async function renderPage(params: Record<string, string | string[]> = {}) {
  render(await MyPostsPage({ searchParams: Promise.resolve(params) }));
}

const pageHeader = () => {
  const header = screen.getByRole("heading", { level: 1, name: "My posts" }).closest("header");
  if (!header) throw new Error("The h1 is not inside the page header");
  return header;
};

beforeEach(() => {
  suspendList = false;
  realList = null;
  mockServerFetch.mockReset();
});

describe("/blog/mine page (BLG-7, BLG-03)", () => {
  it("PDF §9 'Blog Editor / Drafts': is Dynamic SSR (rendered on every request, never cached)", () => {
    expect(dynamic).toBe("force-dynamic");
    expect(metadata.title).toBe("My posts");
  });

  it("accessibility: one h1 'My posts', and opens on page 1 by default", async () => {
    await renderPage();

    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(screen.getByRole("heading", { level: 1, name: "My posts" })).toBeInTheDocument();
    expect(screen.getByText("list page 1")).toBeInTheDocument();
  });

  it.each([
    [{ page: "2" }, "list page 2"],
    [{ page: "15" }, "list page 15"],
  ])("GEN-05: reads the page from the URL %o", async (params, list) => {
    await renderPage(params);
    expect(screen.getByText(list)).toBeInTheDocument();
  });

  it.each([{ page: "0" }, { page: "-2" }, { page: "abc" }, { page: "2.5" }, { page: "" }, { page: ["x", "3"] }])(
    "falls back safely to page 1 for an invalid page %o (no error)",
    async (params) => {
      await expect(renderPage(params)).resolves.toBeUndefined();
      expect(screen.getByText("list page 1")).toBeInTheDocument();
    },
  );

  it("GEN-16: shows the loading state while the list loads", async () => {
    suspendList = true;
    await renderPage({ page: "2" });

    expect(screen.getByRole("status")).toHaveTextContent("Loading your posts…");
    expect(screen.queryByText(/list page/)).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1, name: "My posts" })).toBeInTheDocument();
  });

  describe("BLG-01: the header's 'Write a post' link to /blog/new is always there", () => {
    it.each([
      ["the user has posts (page 1)", postsPage(3, 1, 3), 1, "3 posts"],
      ["a later page of the list (page 2)", postsPage(5, 2, 15), 2, "15 posts"],
      ["the user has no posts yet", postsPage(0, 1, 0), 1, "You have not written any posts yet"],
      ["a page past the end", postsPage(0, 9, 25), 9, "There are no posts on this page"],
      ["the list failed to load", new ApiError(500, "Something went wrong on our side."), 1, "We couldn't load your posts"],
    ])("when %s: exactly one 'Write a post' link, in the header", async (_state, answer, page, listText) => {
      await withRealList(answer, page);
      await renderPage(page === 1 ? {} : { page: String(page) });

      expect(screen.getByText(listText)).toBeInTheDocument();
      const writeLinks = screen.getAllByRole("link", { name: "Write a post" });
      expect(writeLinks).toHaveLength(1);
      expect(within(pageHeader()).getByRole("link", { name: "Write a post" })).toBe(writeLinks[0]);
      expect(writeLinks[0]).toHaveAttribute("href", "/blog/new");
    });

    it("while the list is loading", async () => {
      suspendList = true;
      await renderPage({ page: "2" });

      expect(screen.getByRole("status")).toHaveTextContent("Loading your posts…");
      expect(within(pageHeader()).getByRole("link", { name: "Write a post" })).toHaveAttribute("href", "/blog/new");
    });

    it.each([
      ["a page past the end", postsPage(0, 9, 25), 9, /^Go to the first page$/, "/blog/mine"],
      ["an error on page 2", new ApiError(0, "We couldn't reach the server."), 2, /Try again/, "/blog/mine?page=2"],
    ])("GEN-04, GEN-16: %s still offers its own next step besides 'Write a post'", async (_state, answer, page, name, href) => {
      await withRealList(answer, page);
      await renderPage({ page: String(page) });

      expect(screen.getByRole("link", { name })).toHaveAttribute("href", href);
      expect(within(pageHeader()).getByRole("link", { name: "Write a post" })).toBeInTheDocument();
    });

    it("accessibility: one h1, and the link comes right after the heading and before the list in keyboard order", async () => {
      await withRealList(postsPage(1, 1, 1), 1);
      await renderPage();

      expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
      const links = screen.getAllByRole("link");
      expect(links[0]).toHaveAccessibleName("Write a post");
      expect(links[1]).toHaveAccessibleName("Edit: Post p1-0");
    });
  });
});
