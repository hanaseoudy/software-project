import { render, screen } from "@testing-library/react";
import { use } from "react";

import MyPostsPage, { dynamic, metadata } from "./page";

// The list is an async Server Component with its own tests (my-posts-list.test.tsx);
// here it only reports the page it was asked to show, or suspends like a list that is loading.
let suspendList = false;
const never = new Promise<never>(() => {});
jest.mock("./my-posts-list", () => ({
  MyPostsList: ({ page }: { page: number }) => {
    if (suspendList) use(never);
    return <p>list page {page}</p>;
  },
}));

async function renderPage(params: Record<string, string | string[]> = {}) {
  render(await MyPostsPage({ searchParams: Promise.resolve(params) }));
}

beforeEach(() => {
  suspendList = false;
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
});
