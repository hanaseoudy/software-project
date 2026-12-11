import { renderToString } from "react-dom/server";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";

import { useCurrentUser } from "@/components/auth";
import { ToastProvider } from "@/components/feedback";
import { ApiError, apiFetch, type ApiFetchInit } from "@/lib/api";

import { validateComment } from "./comments";
import { DraftFallback } from "./draft-fallback";
import BlogPostPage, { generateMetadata, revalidate } from "./page";
import { getPublicPost, POST_REVALIDATE_SECONDS, type BlogPost } from "./post-api";
import { PostArticle } from "./post-article";
import { PostInteractions } from "./post-interactions";

const push = jest.fn();
jest.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));
jest.mock("@/components/auth", () => ({ useCurrentUser: jest.fn() }));
jest.mock("@/components/moderation", () => ({
  ...jest.requireActual("@/components/moderation"), // the real AdminContentActions (GEN-10)
  ReportButton: (props: { contentType: string; contentId: string }) => (
    <button type="button">
      Report {props.contentType} {props.contentId}
    </button>
  ),
}));
jest.mock("@/lib/api", () => {
  const actual = jest.requireActual("@/lib/api");
  return { ...actual, apiFetch: jest.fn() };
});
jest.mock("./post-api", () => {
  const actual = jest.requireActual("./post-api");
  return { ...actual, getPublicPost: jest.fn() };
});
const mockFetch = apiFetch as jest.MockedFunction<typeof apiFetch>;
const mockUser = useCurrentUser as jest.MockedFunction<typeof useCurrentUser>;
const mockPublicPost = getPublicPost as jest.MockedFunction<typeof getPublicPost>;

const ME = { id: "u1", firstName: "Kenzy", lastName: "E", email: "k@test.com", role: "user", providerType: null, providerId: null, mustChangePassword: false, emailVerified: true };
const asUser = () => mockUser.mockReturnValue({ status: "authenticated", user: ME } as unknown as ReturnType<typeof useCurrentUser>);
const asGuest = () => mockUser.mockReturnValue({ status: "guest", user: null } as unknown as ReturnType<typeof useCurrentUser>);

const POST: BlogPost = {
  id: "p1",
  title: "Three days in Luxor",
  author: { id: "a1", name: "Mona Adel" },
  createdAt: "2026-11-09T12:00:00.000Z",
  content: "We started the morning at Karnak Temple.",
  tags: ["egypt", "history"],
  images: ["/api/uploads/posts/one.jpg"],
  likesCount: 3,
  likedByMe: false,
  comments: [
    { id: "c1", author: { id: "x1", name: "Omar Ali" }, text: "Great tips!", createdAt: "2026-11-09T13:00:00.000Z" },
    { id: "c2", author: { id: "u1", name: "Kenzy E" }, text: "Thanks for sharing", createdAt: "2026-11-09T14:00:00.000Z" },
  ],
};

let viewerPost: Partial<BlogPost> = {};
beforeEach(() => {
  push.mockReset();
  mockFetch.mockReset();
  mockPublicPost.mockReset();
  viewerPost = {};
  asUser();
  window.history.pushState({}, "", "/blog/p1");
  mockFetch.mockImplementation(async (path: string, options?: ApiFetchInit) => {
    const init = options as { method?: string; json?: { text?: string } } | undefined;
    if (path === "/posts/p1" && !init?.method) return { ...POST, ...viewerPost };
    if (path === "/posts/p1/like") return init?.method === "POST" ? { liked: true, likesCount: 4 } : { liked: false, likesCount: 2 };
    // CommentResponseDto: the author has only an id
    if (path === "/posts/p1/comments") return { id: "c3", postId: "p1", author: { id: "u1" }, text: init?.json?.text, createdAt: "2026-11-09T15:00:00.000Z" };
    if (path === "/comments/c2" && init?.method === "PATCH") return { id: "c2", postId: "p1", author: { id: "u1" }, text: init.json?.text, createdAt: "2026-11-09T14:00:00.000Z" };
    if (path === "/comments/c2" && init?.method === "DELETE") return undefined;
    throw new Error(`unexpected ${init?.method ?? "GET"} ${path}`);
  });
});

function renderInteractions(post: BlogPost = POST) {
  render(
    <ToastProvider>
      <PostInteractions initial={post} />
    </ToastProvider>,
  );
}
const commentItems = () => within(screen.getByRole("list", { name: "Comments, oldest first" })).getAllByRole("listitem");

describe("/blog/[id] page (BLG-02)", () => {
  it("PDF §9: the post is static (ISR), refreshed at most every minute", () => {
    expect(revalidate).toBe(POST_REVALIDATE_SECONDS);
  });

  it("BLG-02: shows title, author (author page link), date, body, tags (tag links) and images", async () => {
    mockPublicPost.mockResolvedValue(POST);
    asGuest();
    render(<ToastProvider>{await BlogPostPage({ params: Promise.resolve({ id: "p1" }) })}</ToastProvider>);
    expect(screen.getByRole("heading", { level: 1, name: "Three days in Luxor" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Mona Adel" })).toHaveAttribute("href", "/authors/a1");
    expect(screen.getByText("We started the morning at Karnak Temple.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "#egypt" })).toHaveAttribute("href", "/blog/tags/egypt");
    expect(screen.getByRole("img", { name: /Image 1 of 1/ })).toHaveAttribute("src", "/api/uploads/posts/one.jpg");
    expect(screen.getByText("3 likes")).toBeInTheDocument();
    expect(commentItems()).toHaveLength(2);
    expect(mockFetch).not.toHaveBeenCalled(); // a guest needs no second request
  });

  it("SEO: the page title and description come from the post", async () => {
    mockPublicPost.mockResolvedValue(POST);
    const metadata = await generateMetadata({ params: Promise.resolve({ id: "p1" }) });
    expect(metadata.title).toBe("Three days in Luxor");
    expect(metadata.description).toBe("We started the morning at Karnak Temple.");
  });

  it("GEN-10: a hidden post or someone else's draft (404) goes to the draft check, which shows 'not found'", async () => {
    mockPublicPost.mockRejectedValue(new ApiError(404, "Post not found"));
    asGuest();
    render(<ToastProvider>{await BlogPostPage({ params: Promise.resolve({ id: "p1" }) })}</ToastProvider>);
    expect(await screen.findByRole("heading", { name: "Post not found" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Back to the blog" })).toHaveAttribute("href", "/blog");
  });

  it("GEN-16: a server error shows the message and a way back", async () => {
    mockPublicPost.mockRejectedValue(new ApiError(500, "Something went wrong on our side. Please try again later."));
    asGuest();
    render(<ToastProvider>{await BlogPostPage({ params: Promise.resolve({ id: "p1" }) })}</ToastProvider>);
    expect(screen.getByRole("alert")).toHaveTextContent("Something went wrong on our side. Please try again later.");
  });
});

describe("DraftFallback (BLG-04, GEN-10)", () => {
  it("the logged-in author sees their own draft", async () => {
    viewerPost = { status: "draft" };
    render(<DraftFallback id="p1" />);
    expect(await screen.findByText("Draft: only you can see this post")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1, name: "Three days in Luxor" })).toBeInTheDocument();
  });

  it("GEN-10: the author or an admin sees a hidden post, labelled as hidden", async () => {
    viewerPost = { hidden: true };
    render(<DraftFallback id="p1" />);
    expect(await screen.findByText("Hidden by an admin: only its author and admins can see this post")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1, name: "Three days in Luxor" })).toBeInTheDocument();
  });
});

describe("Likes (BLG-06)", () => {
  it("BLG-06: a logged-in reader sees Like, likes once (POST) and the count goes up", async () => {
    renderInteractions();
    const like = await screen.findByRole("button", { name: "Like" });
    await waitFor(() => expect(like).toBeEnabled());
    fireEvent.click(like);
    expect(await screen.findByRole("button", { name: "Unlike" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByText("4 likes")).toBeInTheDocument();
    expect(mockFetch).toHaveBeenCalledWith("/posts/p1/like", { method: "POST" });
  });

  it("BLG-06: a reader who already liked it sees Unlike (likedByMe) and can remove the like (DELETE)", async () => {
    viewerPost = { likedByMe: true };
    renderInteractions();
    const unlike = await screen.findByRole("button", { name: "Unlike" });
    fireEvent.click(unlike);
    expect(await screen.findByRole("button", { name: "Like" })).toHaveAttribute("aria-pressed", "false");
    expect(screen.getByText("2 likes")).toBeInTheDocument();
    expect(mockFetch).toHaveBeenCalledWith("/posts/p1/like", { method: "DELETE" });
  });

  it("BLG-06: 'already liked' (409) switches to Unlike instead of showing an error", async () => {
    const base = mockFetch.getMockImplementation()!;
    mockFetch.mockImplementation(async (path: string, init?: unknown) => {
      if (path === "/posts/p1/like") throw new ApiError(409, "You have already liked this post");
      return base(path, init as never);
    });
    renderInteractions();
    const like = await screen.findByRole("button", { name: "Like" });
    await waitFor(() => expect(like).toBeEnabled());
    fireEvent.click(like);
    expect(await screen.findByRole("button", { name: "Unlike" })).toBeInTheDocument();
  });

  it("ACC-10: a guest pressing Like, Comment or Report goes to login and back to this post", () => {
    asGuest();
    renderInteractions();
    for (const name of ["Like", "Comment"]) {
      push.mockReset();
      fireEvent.click(screen.getByRole("button", { name }));
      expect(push).toHaveBeenCalledWith("/login?returnTo=%2Fblog%2Fp1");
    }
    push.mockReset();
    fireEvent.click(screen.getAllByRole("button", { name: "Report" })[0]);
    expect(push).toHaveBeenCalledWith("/login?returnTo=%2Fblog%2Fp1");
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it("GEN-09: a logged-in reader can report the post (shared Report button)", async () => {
    renderInteractions();
    expect(await screen.findByRole("button", { name: "Report post p1" })).toBeInTheDocument();
  });
});

describe("Comments (BLG-05, BLG-07, GEN-09)", () => {
  it("BLG-05: comments are shown oldest first", async () => {
    renderInteractions();
    await screen.findByRole("button", { name: "Like" });
    expect(commentItems().map((li) => within(li).getByText(/Great tips|Thanks/).textContent)).toEqual(["Great tips!", "Thanks for sharing"]);
  });

  it("validateComment: non-empty and at most 500 characters (UX only)", () => {
    expect(validateComment("   ").text).toHaveLength(1);
    expect(validateComment("a".repeat(500))).toEqual({});
    expect(validateComment("a".repeat(501)).text).toHaveLength(1);
  });

  it("BLG-05: adds a comment at the end (POST) and empties the box", async () => {
    renderInteractions();
    const box = await screen.findByLabelText(/^Add a comment/);
    expect(box).toHaveAttribute("maxLength", "500");
    fireEvent.change(box, { target: { value: "  Lovely trip  " } });
    fireEvent.click(screen.getByRole("button", { name: "Post comment" }));
    await waitFor(() => expect(commentItems()).toHaveLength(3));
    expect(mockFetch).toHaveBeenCalledWith("/posts/p1/comments", { method: "POST", json: { text: "Lovely trip" } });
    expect(commentItems()[2]).toHaveTextContent("Lovely trip");
    expect(within(commentItems()[2]).getByRole("link", { name: "Kenzy E" })).toHaveAttribute("href", "/authors/u1");
    expect(box).toHaveValue("");
  });

  it("BLG-05: an empty comment is not sent", async () => {
    renderInteractions();
    await screen.findByLabelText(/^Add a comment/);
    fireEvent.click(screen.getByRole("button", { name: "Post comment" }));
    expect(screen.getByText("Write a comment first.")).toBeInTheDocument();
    expect(mockFetch).not.toHaveBeenCalledWith("/posts/p1/comments", expect.anything());
  });

  it("GEN-02: shows the backend's field error next to the comment box", async () => {
    const base = mockFetch.getMockImplementation()!;
    mockFetch.mockImplementation(async (path: string, init?: unknown) => {
      if (path === "/posts/p1/comments") throw new ApiError(400, "Validation failed", { text: ["Comment must be at most 500 characters"] });
      return base(path, init as never);
    });
    renderInteractions();
    fireEvent.change(await screen.findByLabelText(/^Add a comment/), { target: { value: "Hi" } });
    fireEvent.click(screen.getByRole("button", { name: "Post comment" }));
    expect(await screen.findByText("Comment must be at most 500 characters")).toBeInTheDocument();
  });

  it("BLG-07: only my own comment has Edit and Delete; others have Report (GEN-09)", async () => {
    renderInteractions();
    await screen.findByRole("button", { name: "Like" });
    const [theirs, mine] = commentItems();
    expect(within(theirs).queryByRole("button", { name: "Edit" })).not.toBeInTheDocument();
    expect(within(theirs).getByRole("button", { name: "Report comment c1" })).toBeInTheDocument();
    expect(within(mine).getByRole("button", { name: "Edit" })).toBeInTheDocument();
    expect(within(mine).getByRole("button", { name: "Delete" })).toBeInTheDocument();
    expect(within(mine).queryByRole("button", { name: /Report/ })).not.toBeInTheDocument();
  });

  it("BLG-07: edits my comment (PATCH)", async () => {
    renderInteractions();
    await screen.findByRole("button", { name: "Like" });
    fireEvent.click(within(commentItems()[1]).getByRole("button", { name: "Edit" }));
    const box = screen.getByLabelText(/^Edit your comment/);
    expect(box).toHaveValue("Thanks for sharing");
    fireEvent.change(box, { target: { value: "Thanks a lot" } });
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(commentItems()[1]).toHaveTextContent("Thanks a lot"));
    expect(mockFetch).toHaveBeenCalledWith("/comments/c2", { method: "PATCH", json: { text: "Thanks a lot" } });
  });

  it("BLG-07 / GEN-03: deleting my comment asks first, then sends DELETE", async () => {
    renderInteractions();
    await screen.findByRole("button", { name: "Like" });
    fireEvent.click(within(commentItems()[1]).getByRole("button", { name: "Delete" }));
    expect(await screen.findByText("Delete this comment?")).toBeInTheDocument();
    expect(mockFetch).not.toHaveBeenCalledWith("/comments/c2", expect.anything());
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Delete comment" }));
    });
    await waitFor(() => expect(screen.getAllByRole("listitem", { hidden: true })).toHaveLength(1));
    expect(mockFetch).toHaveBeenCalledWith("/comments/c2", { method: "DELETE" });
  });

  it("GEN-04: no comments shows a friendly empty state", async () => {
    viewerPost = { comments: [] };
    renderInteractions({ ...POST, comments: [] });
    expect(await screen.findByRole("heading", { name: "No comments yet" })).toBeInTheDocument();
  });
});

describe("Switching accounts on the same tab (no private state carried over)", () => {
  const OTHER = { ...ME, id: "u2", firstName: "Sara", lastName: "M", email: "s@test.com" };
  const as = (user: typeof ME | null) =>
    mockUser.mockReturnValue({ status: user ? "authenticated" : "guest", user } as unknown as ReturnType<typeof useCurrentUser>);
  // GET /posts/p1 answers for whoever is logged in now (the cookie decides on the real backend)
  function answerPerUser(perUser: Record<string, () => Promise<unknown>>) {
    const base = mockFetch.getMockImplementation()!;
    mockFetch.mockImplementation(async (path: string, init?: unknown) => {
      const current = mockUser.mock.results.at(-1)?.value as { user: { id: string } | null };
      if (path === "/posts/p1" && !(init as { method?: string } | undefined)?.method) return perUser[current.user?.id ?? "guest"]() as never;
      return base(path, init as never);
    });
  }
  const page = (ui: React.ReactElement) => <ToastProvider>{ui}</ToastProvider>;

  it("BLG-06: user B does not see user A's Unlike; the post is loaded again for B", async () => {
    answerPerUser({ u1: async () => ({ ...POST, likedByMe: true }), u2: async () => ({ ...POST, likedByMe: false }) });
    as(ME);
    const { rerender } = render(page(<PostInteractions initial={POST} />));
    expect(await screen.findByRole("button", { name: "Unlike" })).toBeInTheDocument();

    as(OTHER);
    rerender(page(<PostInteractions initial={POST} />));
    expect(await screen.findByRole("button", { name: "Like" })).toHaveAttribute("aria-pressed", "false");
    expect(screen.queryByRole("button", { name: "Unlike" })).not.toBeInTheDocument();
    expect(mockFetch.mock.calls.filter(([path, init]) => path === "/posts/p1" && !init?.method)).toHaveLength(2);
  });

  it("BLG-06: a late answer for user A is ignored after user B logs in", async () => {
    let answerA!: (post: BlogPost) => void;
    answerPerUser({ u1: () => new Promise((resolve) => (answerA = resolve)), u2: async () => ({ ...POST, likedByMe: false }) });
    as(ME);
    const { rerender } = render(page(<PostInteractions initial={POST} />));
    as(OTHER);
    rerender(page(<PostInteractions initial={POST} />));
    expect(await screen.findByRole("button", { name: "Like" })).toBeEnabled();

    await act(async () => answerA({ ...POST, likedByMe: true, likesCount: 99 }));
    expect(screen.getByRole("button", { name: "Like" })).toBeInTheDocument();
    expect(screen.queryByText("99 likes")).not.toBeInTheDocument();
  });

  it("BLG-07: user A's comment edit box closes and user B gets no Edit / Delete on A's comment", async () => {
    as(ME);
    const { rerender } = render(page(<PostInteractions initial={POST} />));
    await waitFor(() => expect(screen.getByRole("button", { name: "Like" })).toBeEnabled());
    fireEvent.click(within(commentItems()[1]).getByRole("button", { name: "Edit" }));
    expect(screen.getByLabelText(/^Edit your comment/)).toBeInTheDocument();

    as(OTHER);
    rerender(page(<PostInteractions initial={POST} />));
    await waitFor(() => expect(screen.getByRole("button", { name: "Like" })).toBeEnabled());
    expect(screen.queryByLabelText(/^Edit your comment/)).not.toBeInTheDocument();
    expect(within(commentItems()[1]).queryByRole("button", { name: "Edit" })).not.toBeInTheDocument();
    expect(within(commentItems()[1]).queryByRole("button", { name: "Delete" })).not.toBeInTheDocument();
  });

  it("GEN-10: user A's draft disappears when user B logs in (B gets 404 -> not found)", async () => {
    answerPerUser({
      u1: async () => ({ ...POST, status: "draft" }),
      u2: async () => {
        throw new ApiError(404, "Post not found");
      },
    });
    as(ME);
    const { rerender } = render(<DraftFallback id="p1" />);
    expect(await screen.findByText("Draft: only you can see this post")).toBeInTheDocument();

    as(OTHER);
    rerender(<DraftFallback id="p1" />);
    expect(await screen.findByRole("heading", { name: "Post not found" })).toBeInTheDocument();
    expect(screen.queryByText("Three days in Luxor")).not.toBeInTheDocument();
    expect(screen.queryByText("Draft: only you can see this post")).not.toBeInTheDocument();
  });

  it("GEN-10: user A's draft disappears after logout (guest)", async () => {
    answerPerUser({ u1: async () => ({ ...POST, status: "draft" }) });
    as(ME);
    const { rerender } = render(<DraftFallback id="p1" />);
    expect(await screen.findByText("Draft: only you can see this post")).toBeInTheDocument();

    as(null);
    rerender(<DraftFallback id="p1" />);
    expect(await screen.findByRole("heading", { name: "Post not found" })).toBeInTheDocument();
    expect(screen.queryByText("Three days in Luxor")).not.toBeInTheDocument();
  });
});

describe("Admin hide / delete on the post page (GEN-10)", () => {
  const ADMIN = { ...ME, id: "ad1", firstName: "Hana", lastName: "Admin", role: "admin" };
  const asAdmin = () => mockUser.mockReturnValue({ status: "authenticated", user: ADMIN } as unknown as ReturnType<typeof useCurrentUser>);
  const adminGroup = (label: "post" | "comment") => screen.queryAllByRole("group", { name: `Admin actions for this ${label}` });
  beforeEach(() => {
    const base = mockFetch.getMockImplementation()!;
    mockFetch.mockImplementation(async (path: string, init?: unknown) => {
      const method = (init as { method?: string } | undefined)?.method;
      const match = /^\/admin\/content\/(post|comment)\/(\w+)(\/hide)?$/.exec(path);
      if (match && method === (match[3] ? "PATCH" : "DELETE"))
        return { action: match[3] ? "hide" : "delete", contentType: match[1], contentId: match[2], reportsResolved: 0 } as never;
      return base(path, init as never);
    });
  });
  const ready = () => waitFor(() => expect(screen.getByRole("button", { name: /^(Like|Unlike)$/ })).toBeEnabled());

  it("GEN-10: an admin sees Hide and Delete for the post and for every comment", async () => {
    asAdmin();
    renderInteractions();
    await ready();
    expect(adminGroup("post")).toHaveLength(1);
    expect(within(adminGroup("post")[0]).getByRole("button", { name: "Hide" })).toBeInTheDocument();
    expect(within(adminGroup("post")[0]).getByRole("button", { name: "Delete" })).toBeInTheDocument();
    commentItems().forEach((item) => {
      const group = within(item).getByRole("group", { name: "Admin actions for this comment" });
      expect(within(group).getByRole("button", { name: "Hide" })).toBeInTheDocument();
      expect(within(group).getByRole("button", { name: "Delete" })).toBeInTheDocument();
    });
  });

  it("GEN-10: an admin can also hide their own comment (Edit stays, the admin Delete replaces the normal one)", async () => {
    asAdmin();
    viewerPost = { comments: [{ id: "c9", author: { id: "ad1", name: "Hana Admin" }, text: "Admin note", createdAt: "2026-11-09T15:00:00.000Z" }] };
    renderInteractions({ ...POST, ...viewerPost });
    await ready();
    const item = commentItems()[0];
    expect(within(item).getByRole("button", { name: "Edit" })).toBeInTheDocument();
    expect(within(item).getAllByRole("button", { name: "Delete" })).toHaveLength(1);
    fireEvent.click(within(item).getByRole("button", { name: "Hide" }));
    fireEvent.click(await screen.findByRole("button", { name: "Hide comment" }));
    await waitFor(() => expect(screen.queryByText("Admin note")).not.toBeInTheDocument());
    expect(mockFetch).toHaveBeenCalledWith("/admin/content/comment/c9/hide", { method: "PATCH" });
  });

  it("BLG-07: a registered user's own comment keeps the normal Delete (DELETE /api/comments/:id), with no Hide", async () => {
    renderInteractions();
    await waitFor(() => expect(screen.getByRole("button", { name: "Like" })).toBeEnabled());
    const mine = commentItems()[1];
    expect(within(mine).queryByRole("button", { name: "Hide" })).not.toBeInTheDocument();
    fireEvent.click(within(mine).getByRole("button", { name: "Delete" }));
    fireEvent.click(await screen.findByRole("button", { name: "Delete comment" }));
    await waitFor(() => expect(mockFetch).toHaveBeenCalledWith("/comments/c2", { method: "DELETE" }));
  });

  it("GEN-10: registered users and guests see no admin actions", async () => {
    const { unmount } = render(
      <ToastProvider>
        <PostInteractions initial={POST} />
      </ToastProvider>,
    ); // a registered user
    await ready();
    expect(adminGroup("post")).toHaveLength(0);
    expect(adminGroup("comment")).toHaveLength(0);
    unmount();
    asGuest();
    renderInteractions();
    expect(screen.getByRole("button", { name: "Like" })).toBeInTheDocument(); // the guest version is shown
    expect(adminGroup("post")).toHaveLength(0);
    expect(adminGroup("comment")).toHaveLength(0);
  });

  it("GEN-10 / GEN-03: hiding a comment asks first, sends PATCH and removes it from the list", async () => {
    asAdmin();
    renderInteractions();
    await ready();
    fireEvent.click(within(commentItems()[0]).getByRole("button", { name: "Hide" }));
    expect(mockFetch).not.toHaveBeenCalledWith("/admin/content/comment/c1/hide", expect.anything());
    fireEvent.click(await screen.findByRole("button", { name: "Hide comment" }));
    await waitFor(() => expect(commentItems()).toHaveLength(1));
    expect(mockFetch).toHaveBeenCalledWith("/admin/content/comment/c1/hide", { method: "PATCH" });
    expect(screen.queryByText("Great tips!")).not.toBeInTheDocument();
    expect(screen.getByText("Thanks for sharing")).toBeInTheDocument();
  });

  it("GEN-10 / GEN-03: deleting a comment asks first, sends DELETE and removes it from the list", async () => {
    asAdmin();
    renderInteractions();
    await ready();
    fireEvent.click(within(commentItems()[1]).getByRole("button", { name: "Delete" }));
    fireEvent.click(await screen.findByRole("button", { name: "Delete comment" }));
    await waitFor(() => expect(commentItems()).toHaveLength(1));
    expect(mockFetch).toHaveBeenCalledWith("/admin/content/comment/c2", { method: "DELETE" });
    expect(screen.queryByText("Thanks for sharing")).not.toBeInTheDocument();
  });

  it("GEN-10: hiding the post sends PATCH and shows a Hidden badge instead of Hide", async () => {
    asAdmin();
    renderInteractions();
    await ready();
    fireEvent.click(within(adminGroup("post")[0]).getByRole("button", { name: "Hide" }));
    fireEvent.click(await screen.findByRole("button", { name: "Hide post" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
    expect(within(adminGroup("post")[0]).getByText("Hidden")).toBeInTheDocument();
    expect(mockFetch).toHaveBeenCalledWith("/admin/content/post/p1/hide", { method: "PATCH" });
    expect(within(adminGroup("post")[0]).queryByRole("button", { name: "Hide" })).not.toBeInTheDocument();
  });

  it("GEN-10: deleting the post sends DELETE and goes back to the blog", async () => {
    asAdmin();
    renderInteractions();
    await ready();
    fireEvent.click(within(adminGroup("post")[0]).getByRole("button", { name: "Delete" }));
    fireEvent.click(await screen.findByRole("button", { name: "Delete post" }));
    await waitFor(() => expect(push).toHaveBeenCalledWith("/blog"));
    expect(mockFetch).toHaveBeenCalledWith("/admin/content/post/p1", { method: "DELETE" });
  });

});

describe("post and comment times (BLG-02)", () => {
  const SAME_MOMENT = "2026-12-01T18:54:00.000Z";

  it("BLG-02: a post and a comment written at the same moment show the same time", async () => {
    asGuest();
    const post = { ...POST, createdAt: SAME_MOMENT, comments: [{ id: "c9", author: { id: "x1", name: "Omar Ali" }, text: "Same moment", createdAt: SAME_MOMENT }] };
    render(
      <ToastProvider>
        <PostArticle post={post} />
        <PostInteractions initial={post} />
      </ToastProvider>,
    );
    const times = document.querySelectorAll(`time[datetime="${SAME_MOMENT}"]`);
    expect(times).toHaveLength(2);
    // the viewer's local time, the same for both
    const local = new Date(SAME_MOMENT).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" });
    expect(times[0]).toHaveTextContent(local);
    expect(times[1]).toHaveTextContent(local);
  });

  it("BLG-02: the server-built (ISR) page does not fix the time in the server's UTC zone", () => {
    const html = renderToString(<PostArticle post={{ ...POST, createdAt: SAME_MOMENT }} />);
    // the time is filled in by the browser (local time), not written into the cached page
    expect(html).toContain(`<time dateTime="${SAME_MOMENT}"></time>`);
  });
});
