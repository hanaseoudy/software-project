import { render, screen, within } from "@testing-library/react";
import { notFound } from "next/navigation";

import { ApiError } from "@/lib/api";
import { serverFetch } from "@/lib/api/server";

import { EditPost } from "./edit-post";
import EditPostPage, { dynamic, metadata } from "./page";

jest.mock("@/lib/api/server", () => ({ serverFetch: jest.fn() }));
const NOT_FOUND = new Error("NEXT_NOT_FOUND");
jest.mock("next/navigation", () => ({ notFound: jest.fn(() => { throw NOT_FOUND; }) }));
jest.mock("@/components/auth", () => ({ SessionRecovery: () => <p>Session recovery</p> }));
jest.mock("./edit-post", () => ({ EditPost: jest.fn(() => <p>Editor</p>) }));

const mockServerFetch = serverFetch as jest.MockedFunction<typeof serverFetch>;
const mockEditPost = EditPost as jest.MockedFunction<typeof EditPost>;

const POST = {
  id: "p 1",
  title: "Three days in Luxor",
  author: { id: "u1", name: "Mona Adel" },
  createdAt: "2026-11-09T12:00:00.000Z",
  content: "We started at Karnak.",
  tags: ["egypt"],
  images: [],
  likesCount: 0,
  likedByMe: false,
  comments: [],
  status: "draft" as const,
};

async function renderPage(id = "p 1") {
  return render(await EditPostPage({ params: Promise.resolve({ id }) }));
}

beforeEach(() => {
  mockServerFetch.mockReset();
  mockEditPost.mockClear();
  (notFound as unknown as jest.Mock).mockClear();
});

describe("/blog/[id]/edit server page (BLG-6: BLG-04, BE-6)", () => {
  it("loads GET /api/posts/<id> with serverFetch (login cookie, no cache), the id encoded once, and passes it to the editor", async () => {
    mockServerFetch.mockResolvedValue(POST);
    await renderPage("p 1");

    expect(mockServerFetch.mock.calls).toEqual([["/posts/p%201"]]);
    expect(mockEditPost).toHaveBeenCalledTimes(1);
    expect(mockEditPost.mock.calls[0][0]).toEqual({ post: POST });
    expect(screen.getByRole("main")).toHaveTextContent("Editor");
  });

  it("404 (unknown or invalid id, hidden post, someone else's draft) is the not-found page, with no editor", async () => {
    mockServerFetch.mockRejectedValue(new ApiError(404, "Post not found"));
    await expect(renderPage()).rejects.toBe(NOT_FOUND);
    expect(notFound).toHaveBeenCalledTimes(1);
    expect(mockEditPost).not.toHaveBeenCalled();
  });

  it("401 renders the session recovery like other pages, with no editor", async () => {
    mockServerFetch.mockRejectedValue(new ApiError(401, "Not authenticated"));
    await renderPage();
    expect(screen.getByText("Session recovery")).toBeInTheDocument();
    expect(mockEditPost).not.toHaveBeenCalled();
  });

  it("a server error shows an error with Try again on this page, with no editor", async () => {
    mockServerFetch.mockRejectedValue(new ApiError(500, "Could not load the post"));
    await renderPage("p 1");

    const alert = screen.getByRole("alert");
    expect(within(alert).getByRole("heading", { name: "We couldn't load this post" })).toBeInTheDocument();
    expect(within(alert).getByText("Could not load the post")).toBeInTheDocument();
    expect(within(alert).getByRole("link", { name: "Try again" })).toHaveAttribute("href", "/blog/p%201/edit");
    expect(mockEditPost).not.toHaveBeenCalled();
    expect(notFound).not.toHaveBeenCalled();
  });

  it("an unexpected error shows a generic message, never the raw error", async () => {
    mockServerFetch.mockRejectedValue(new TypeError("fetch failed"));
    await renderPage();
    expect(screen.getByText("Something went wrong. Please try again.")).toBeInTheDocument();
    expect(screen.queryByText(/fetch failed/)).not.toBeInTheDocument();
  });

  it("PDF §9 'Blog Editor / Drafts': rendered on every request (Dynamic SSR), titled 'Edit post'", () => {
    expect(dynamic).toBe("force-dynamic");
    expect(metadata).toEqual({ title: "Edit post" });
  });
});
