import { render, screen, within } from "@testing-library/react";

import { ApiError } from "@/lib/api";
import { serverFetch } from "@/lib/api/server";

import { MyPostsList } from "./my-posts-list";

jest.mock("@/lib/api/server", () => ({ serverFetch: jest.fn() }));
jest.mock("@/components/auth", () => ({ SessionRecovery: () => <p>session recovery</p> }));

const mockServerFetch = serverFetch as jest.MockedFunction<typeof serverFetch>;

// One item of GET /api/posts/mine (backend MyPostSummaryDto), fictional data. Noon UTC is
// the same calendar day in every time zone, so the date check does not depend on the machine.
const post = (id: string, extra: object = {}) => ({
  id,
  title: `Post ${id}`,
  status: "published",
  createdAt: "2026-11-09T12:00:00.000Z",
  likesCount: 3,
  commentsCount: 1,
  hidden: false,
  ...extra,
});
// The backend's GEN-05 page shape.
const page = (items: object[], extra: { page?: number; total?: number } = {}) => {
  const total = extra.total ?? items.length;
  return { items, total, page: extra.page ?? 1, pageSize: 10, totalPages: Math.ceil(total / 10) };
};

function answer(value: unknown) {
  mockServerFetch.mockImplementation(async () => {
    if (value instanceof Error) throw value;
    return value as never;
  });
}

async function renderList(pageNumber = 1) {
  render(await MyPostsList({ page: pageNumber }));
}

const list = () => screen.getByRole("list", { name: "My posts" });
const items = () => within(list()).getAllByRole("listitem");

beforeEach(() => mockServerFetch.mockReset());

describe("MyPostsList (BLG-03, GEN-05)", () => {
  it.each([
    [1, "/posts/mine?page=1"],
    [3, "/posts/mine?page=3"],
  ])("BLG-03: page %i asks GET /api/posts/mine for exactly that page", async (pageNumber, path) => {
    answer(page([]));
    await renderList(pageNumber);
    // Only the path: the login cookie and no-store come from serverFetch (my-posts-request.test.ts).
    expect(mockServerFetch).toHaveBeenCalledTimes(1);
    expect(mockServerFetch).toHaveBeenCalledWith(path);
  });

  it("BLG-03: a published post shows title, status, date, like count and comment count, with Edit and View links", async () => {
    answer(page([post("p1", { title: "Three days in Luxor", likesCount: 12, commentsCount: 4 })]));
    await renderList();

    const [item] = items();
    expect(within(item).getByRole("heading", { level: 2, name: "Three days in Luxor" })).toBeInTheDocument();
    expect(within(item).getByText("Published")).toBeInTheDocument();
    const time = item.querySelector("time");
    expect(time).toHaveAttribute("dateTime", "2026-11-09T12:00:00.000Z");
    expect(time).toHaveTextContent("9 Nov 2026");
    expect(item).toHaveTextContent("12 likes");
    expect(item).toHaveTextContent("4 comments");
    expect(within(item).getByRole("link", { name: "Edit: Three days in Luxor" })).toHaveAttribute("href", "/blog/p1/edit");
    expect(within(item).getByRole("link", { name: "View: Three days in Luxor" })).toHaveAttribute("href", "/blog/p1");
  });

  it("BLG-03: drafts are listed with a Draft badge, an Edit link and a 'Preview draft' link (no 'View')", async () => {
    answer(page([post("d1", { title: "Unfinished trip", status: "draft", likesCount: 0, commentsCount: 0 })]));
    await renderList();

    const [item] = items();
    expect(within(item).getByText("Draft")).toBeInTheDocument();
    expect(within(item).queryByText("Published")).not.toBeInTheDocument();
    expect(item).toHaveTextContent("0 likes");
    expect(item).toHaveTextContent("0 comments");
    expect(within(item).getByRole("link", { name: "Edit: Unfinished trip" })).toHaveAttribute("href", "/blog/d1/edit");
    expect(within(item).getByRole("link", { name: "Preview draft: Unfinished trip" })).toHaveAttribute("href", "/blog/d1");
    expect(within(item).queryByRole("link", { name: /^View/ })).not.toBeInTheDocument();
  });

  it("GEN-10: a post hidden by an admin is labelled 'Hidden by an admin'; others are not", async () => {
    answer(page([post("h1", { title: "Hidden trip", hidden: true }), post("p2", { title: "Visible trip" })]));
    await renderList();

    const [hidden, visible] = items();
    expect(within(hidden).getByText("Hidden by an admin")).toBeInTheDocument();
    expect(within(hidden).getByText("Published")).toBeInTheDocument();
    expect(within(visible).queryByText("Hidden by an admin")).not.toBeInTheDocument();
  });

  it("BLG-03: drafts and published posts are shown together, in the backend's order, with the total and singular counts", async () => {
    answer(
      page(
        [
          post("a", { status: "draft" }),
          post("b", { likesCount: 1, commentsCount: 1 }),
          post("c", { status: "draft" }),
        ],
        { total: 3 },
      ),
    );
    await renderList();

    expect(screen.getByText("3 posts")).toBeInTheDocument();
    const rows = items();
    expect(rows.map((row) => within(row).getByRole("heading").textContent)).toEqual(["Post a", "Post b", "Post c"]);
    expect(rows.map((row) => within(row).getByText(/^(Draft|Published)$/).textContent)).toEqual([
      "Draft",
      "Published",
      "Draft",
    ]);
    expect(rows[1]).toHaveTextContent("1 like · 1 comment");
  });

  it("accessibility: every link has a unique, descriptive name; the status is text, not colour alone", async () => {
    answer(page([post("a", { title: "Cairo" }), post("b", { title: "Aswan", status: "draft" })], { total: 2 }));
    await renderList();

    const names = ["Edit: Cairo", "View: Cairo", "Edit: Aswan", "Preview draft: Aswan"];
    const links = within(list()).getAllByRole("link");
    expect(links).toHaveLength(names.length);
    names.forEach((name, i) => expect(links[i]).toHaveAccessibleName(name));
    expect(links.map((link) => link.textContent)).toEqual(["Edit", "View", "Edit", "Preview draft"]);
    expect(within(items()[1]).getByText("Draft")).toBeVisible();
  });

  it("content safety: a title with HTML or script text is shown as plain text", async () => {
    const title = '<img src=x onerror="alert(1)"><script>alert(2)</script>';
    answer(page([post("x", { title })]));
    const { container } = render(await MyPostsList({ page: 1 }));

    expect(screen.getByRole("heading", { level: 2 })).toHaveTextContent(title);
    expect(container.querySelector("img")).toBeNull();
    expect(container.querySelector("script")).toBeNull();
  });

  describe("GEN-05 pagination (page size 10)", () => {
    const ten = Array.from({ length: 10 }, (_, i) => post(`p${i}`));

    it("no page controls when everything fits on one page (exactly 10 posts)", async () => {
      answer(page(ten, { total: 10 }));
      await renderList();
      expect(items()).toHaveLength(10);
      expect(screen.queryByRole("navigation")).not.toBeInTheDocument();
    });

    it("page controls appear from the 11th post; Next goes to ?page=2", async () => {
      answer(page(ten, { total: 11 }));
      await renderList();

      const nav = screen.getByRole("navigation", { name: "My posts pages" });
      expect(within(nav).getByRole("link", { name: "Next page" })).toHaveAttribute("href", "/blog/mine?page=2");
      expect(within(nav).getByText("1")).toHaveAttribute("aria-current", "page");
    });

    it("on a middle page, Previous goes to /blog/mine (page 1 has no ?page=) and Next to the next page", async () => {
      answer(page(ten, { page: 2, total: 25 }));
      await renderList(2);

      const nav = screen.getByRole("navigation", { name: "My posts pages" });
      expect(within(nav).getByRole("link", { name: "Previous page" })).toHaveAttribute("href", "/blog/mine");
      expect(within(nav).getByRole("link", { name: "Next page" })).toHaveAttribute("href", "/blog/mine?page=3");
    });

    it("a page past the end explains it and links back to the first page (no crash, not the empty message)", async () => {
      answer(page([], { page: 9, total: 25 }));
      await renderList(9);

      expect(screen.getByRole("heading", { name: "There are no posts on this page" })).toBeInTheDocument();
      expect(screen.getByText("Your posts fill 3 pages.")).toBeInTheDocument();
      expect(screen.getByRole("link", { name: "Go to the first page" })).toHaveAttribute("href", "/blog/mine");
      expect(screen.queryByText("You have not written any posts yet")).not.toBeInTheDocument();
    });
  });

  it("GEN-04: no posts at all shows a friendly empty state that points to the header's 'Write a post' (no second identical link)", async () => {
    answer(page([]));
    await renderList();

    expect(screen.getByRole("heading", { name: "You have not written any posts yet" })).toBeInTheDocument();
    expect(screen.getByText(/Use Write a post at the top of the page to start your first one\./)).toBeInTheDocument();
    // The page header always shows "Write a post" (page.test.tsx), so the empty state does not repeat it.
    expect(screen.queryByRole("link", { name: "Write a post" })).not.toBeInTheDocument();
    expect(screen.queryByRole("list")).not.toBeInTheDocument();
    expect(screen.queryByRole("navigation")).not.toBeInTheDocument();
  });

  it("ACC-04: an expired session (401) renders the session recovery instead of re-throwing", async () => {
    answer(new ApiError(401, "Please log in to continue."));
    await expect(renderList()).resolves.toBeUndefined();
    expect(screen.getByText("session recovery")).toBeInTheDocument();
    expect(screen.queryByRole("list")).not.toBeInTheDocument();
  });

  it.each([
    [500, "Something went wrong on our side. Please try again later."],
    [0, "We couldn't reach the server. Check your connection and try again."],
  ])("GEN-16: a %i error shows the message and 'Try again' reloads the same page", async (status, message) => {
    answer(new ApiError(status, message));
    await renderList(2);

    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent("We couldn't load your posts");
    expect(alert).toHaveTextContent(message);
    expect(screen.getByRole("link", { name: /Try again/ })).toHaveAttribute("href", "/blog/mine?page=2");
    expect(screen.queryByRole("list")).not.toBeInTheDocument();
  });
});
