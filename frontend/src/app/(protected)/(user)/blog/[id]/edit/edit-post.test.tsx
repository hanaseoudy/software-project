import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";

import { useCurrentUser } from "@/components/auth";
import { PostForm } from "@/components/blog";
import { ConfirmDialog } from "@/components/dialogs";
import { ToastProvider } from "@/components/feedback";
import { ImageUpload } from "@/components/shared/image-upload";
import { ApiError, apiFetch, type ApiFetchInit } from "@/lib/api";
import type { BlogPost } from "@/app/(public)/blog/[id]/post-api";

import { EditPost } from "./edit-post";

const push = jest.fn();
jest.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));
jest.mock("@/components/auth", () => ({ useCurrentUser: jest.fn() }));
jest.mock("@/lib/api", () => {
  const actual = jest.requireActual("@/lib/api");
  return { ...actual, apiFetch: jest.fn() };
});
// The page must use the shared form, dialog and upload, not copies: the real ones, wrapped to count uses.
jest.mock("@/components/blog", () => {
  const actual = jest.requireActual("@/components/blog");
  return { ...actual, PostForm: jest.fn(actual.PostForm) };
});
jest.mock("@/components/dialogs", () => {
  const actual = jest.requireActual("@/components/dialogs");
  return { ...actual, ConfirmDialog: jest.fn(actual.ConfirmDialog) };
});
jest.mock("@/components/shared/image-upload", () => {
  const actual = jest.requireActual("@/components/shared/image-upload");
  return { ...actual, ImageUpload: jest.fn(actual.ImageUpload) };
});

const mockUser = useCurrentUser as jest.MockedFunction<typeof useCurrentUser>;
const mockApiFetch = apiFetch as jest.MockedFunction<typeof apiFetch>;

const AUTHOR = { id: "u1", firstName: "Mona", lastName: "Adel", email: "author@example.test", role: "user" };
const asUser = (user: typeof AUTHOR = AUTHOR) =>
  mockUser.mockReturnValue({ status: "authenticated", user } as unknown as ReturnType<typeof useCurrentUser>);

const PUBLISHED: BlogPost = {
  id: "p 1",
  title: "Three days in Luxor",
  author: { id: "u1", name: "Mona Adel" },
  createdAt: "2026-11-09T12:00:00.000Z",
  content: "We started at Karnak.",
  tags: ["egypt", "history"],
  images: ["/api/uploads/post/old-1.jpg", "/api/uploads/post/old-2.jpg"],
  // BLG-10: sent only to the author, with the ids that removing an image needs
  imageItems: [
    { id: "o1", url: "/api/uploads/post/old-1.jpg" },
    { id: "o2", url: "/api/uploads/post/old-2.jpg" },
  ],
  likesCount: 3,
  likedByMe: false,
  comments: [],
};
// BE-6: "status" is present only when the author opens their own draft.
const DRAFT: BlogPost = { ...PUBLISHED, status: "draft" };

function renderEditor(post: BlogPost = PUBLISHED) {
  return render(
    <ToastProvider>
      <EditPost post={post} />
    </ToastProvider>,
  );
}

const titleBox = () => screen.getByRole("textbox", { name: /^Title/ });
const bodyBox = () => screen.getByRole("textbox", { name: /^Body/ });
const tagBox = () => screen.getByRole("textbox", { name: /^Tags/ });
const calls = (method: string) => mockApiFetch.mock.calls.filter(([, init]) => (init as ApiFetchInit | undefined)?.method === method);

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function png(name: string): File {
  return new File(["x"], name, { type: "image/png" });
}

/** The file input of the page's "Images" section (the form's own image section is hidden here). */
async function chooseImage(container: HTMLElement, file: File) {
  const section = container.querySelector('section[aria-labelledby="post-images-heading"]');
  const input = section?.querySelector<HTMLInputElement>('input[type="file"]');
  await act(async () => {
    fireEvent.change(input!, { target: { files: [file] } });
  });
}

async function openDialog(trigger: HTMLElement) {
  fireEvent.click(trigger);
  return screen.findByRole("alertdialog");
}

beforeEach(() => {
  push.mockReset();
  mockApiFetch.mockReset();
  asUser();
  (PostForm as unknown as jest.Mock).mockClear();
  (ConfirmDialog as unknown as jest.Mock).mockClear();
  (ImageUpload as unknown as jest.Mock).mockClear();
});

describe("/blog/[id]/edit editor (BLG-6: BLG-04, BLG-08, BLG-10, GEN-08, GEN-03)", () => {
  describe("prefilled form", () => {
    it("shows the post's title, body, tags and images", () => {
      renderEditor();
      expect(screen.getByRole("heading", { level: 1, name: "Edit post" })).toBeInTheDocument();
      expect(titleBox()).toHaveValue("Three days in Luxor");
      expect(bodyBox()).toHaveValue("We started at Karnak.");
      const tags = within(screen.getByRole("list", { name: "Tags added" }));
      expect(tags.getByText("egypt")).toBeInTheDocument();
      expect(tags.getByText("history")).toBeInTheDocument();
      const images = within(screen.getByRole("list", { name: "Images of this post" }));
      expect(images.getByRole("img", { name: "Image 1 of the post" })).toHaveAttribute("src", "/api/uploads/post/old-1.jpg");
      expect(images.getByRole("img", { name: "Image 2 of the post" })).toHaveAttribute("src", "/api/uploads/post/old-2.jpg");
      expect(screen.getByText("2 / 5 images (JPG or PNG, max 5 MB each)")).toBeInTheDocument();
    });

    it("BLG-10: an image the post already had can be removed (DELETE with its id from imageItems)", async () => {
      mockApiFetch.mockResolvedValueOnce({ message: "Image removed", images: [{ id: "o2", url: "/api/uploads/post/old-2.jpg" }] });
      const { container } = renderEditor();

      const dialog = await openDialog(screen.getByRole("button", { name: "Remove image 1 of the post" }));
      fireEvent.click(within(dialog).getByRole("button", { name: "Remove image" }));

      await waitFor(() => expect(container.querySelector('img[src="/api/uploads/post/old-1.jpg"]')).toBeNull());
      expect(mockApiFetch).toHaveBeenCalledWith("/posts/p%201/images/o1", { method: "DELETE" });
      expect(screen.getByRole("img", { name: "Image 1 of the post" })).toHaveAttribute("src", "/api/uploads/post/old-2.jpg");
      expect(screen.getByText("1 / 5 images (JPG or PNG, max 5 MB each)")).toBeInTheDocument();
    });

    it("a published post offers only 'Save changes': no Publish and no Save draft", () => {
      renderEditor(PUBLISHED);
      expect(screen.getByText("This post is currently published.")).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Save changes" })).toBeEnabled();
      expect(screen.queryByRole("button", { name: "Publish" })).not.toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Save draft" })).not.toBeInTheDocument();
    });

    it("a draft offers 'Save draft' and a clearly labelled 'Publish'", () => {
      renderEditor(DRAFT);
      expect(screen.getByText("This post is currently a draft.")).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Save draft" })).toBeEnabled();
      expect(screen.getByRole("button", { name: "Publish" })).toBeEnabled();
      expect(screen.queryByRole("button", { name: "Save changes" })).not.toBeInTheDocument();
    });

    it("Cancel goes back to the post page", () => {
      renderEditor();
      expect(screen.getByRole("link", { name: "Cancel" })).toHaveAttribute("href", "/blog/p%201");
    });
  });

  describe("save (BLG-04: PATCH /api/posts/:id with what changed)", () => {
    it("sends only the changed fields, shows success and goes to the post page", async () => {
      mockApiFetch.mockResolvedValue({ id: "p 1", status: "published", images: [] });
      renderEditor();

      fireEvent.change(titleBox(), { target: { value: "Four days in Luxor" } });
      fireEvent.click(screen.getByRole("button", { name: "Save changes" }));

      await waitFor(() => expect(push).toHaveBeenCalledWith("/blog/p%201"));
      expect(mockApiFetch.mock.calls).toEqual([["/posts/p%201", { method: "PATCH", json: { title: "Four days in Luxor" } }]]);
      expect(screen.getByText("Changes saved")).toBeInTheDocument();
    });

    it("sends changed tags as the whole list", async () => {
      mockApiFetch.mockResolvedValue({ id: "p 1", status: "published", images: [] });
      renderEditor();

      fireEvent.click(screen.getByRole("button", { name: "Remove tag history" }));
      fireEvent.change(tagBox(), { target: { value: "Nile" } });
      fireEvent.keyDown(tagBox(), { key: "Enter" });
      fireEvent.click(screen.getByRole("button", { name: "Save changes" }));

      await waitFor(() => expect(push).toHaveBeenCalled());
      expect(mockApiFetch.mock.calls[0]).toEqual(["/posts/p%201", { method: "PATCH", json: { tags: ["egypt", "nile"] } }]);
    });

    it("disables saving while the request runs, so a second click sends nothing", async () => {
      const save = deferred<unknown>();
      mockApiFetch.mockReturnValue(save.promise as ReturnType<typeof apiFetch>);
      renderEditor();

      fireEvent.change(titleBox(), { target: { value: "New" } });
      fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
      const saving = screen.getByRole("button", { name: "Saving…" });
      expect(saving).toBeDisabled();
      expect(screen.getByText("Saving your changes…")).toHaveAttribute("role", "status");
      fireEvent.click(saving);
      expect(calls("PATCH")).toHaveLength(1);

      await act(async () => save.resolve({ id: "p 1", status: "published", images: [] }));
      expect(push).toHaveBeenCalledTimes(1);
    });
  });

  describe("validation (GEN-02, BLG-08)", () => {
    it("shows the backend's 400 field errors next to the right fields and stays on the page", async () => {
      mockApiFetch.mockRejectedValue(
        new ApiError(400, "Validation failed", {
          title: ["Title must be at most 200 characters"],
          "tags.0": ["Each tag must be at most 30 characters"],
        }),
      );
      renderEditor();

      fireEvent.change(titleBox(), { target: { value: "Changed" } });
      fireEvent.click(screen.getByRole("button", { name: "Save changes" }));

      await waitFor(() => expect(titleBox()).toHaveAccessibleDescription(/Title must be at most 200 characters/));
      expect(tagBox()).toHaveAccessibleDescription(/Each tag must be at most 30 characters/);
      expect(titleBox()).toHaveAttribute("aria-invalid", "true");
      await waitFor(() => expect(titleBox()).toHaveFocus());
      expect(push).not.toHaveBeenCalled();
    });

    it("BLG-08: a sixth tag and a tag over 30 characters are refused before sending", () => {
      renderEditor({ ...PUBLISHED, tags: ["a", "b", "c", "d", "e"] });

      fireEvent.change(tagBox(), { target: { value: "f" } });
      fireEvent.keyDown(tagBox(), { key: "Enter" });
      expect(tagBox()).toHaveAccessibleDescription(/A post can have at most 5 tags/);

      fireEvent.click(screen.getByRole("button", { name: "Remove tag e" }));
      fireEvent.change(tagBox(), { target: { value: "x".repeat(31) } });
      fireEvent.keyDown(tagBox(), { key: "Enter" });
      expect(tagBox()).toHaveAccessibleDescription(/Each tag must be at most 30 characters/);
      expect(mockApiFetch).not.toHaveBeenCalled();
    });
  });

  describe("publish a draft (PATCH status 'published')", () => {
    it("publishes the draft, says so and goes to the post page", async () => {
      mockApiFetch.mockResolvedValue({ id: "p 1", status: "published", images: [] });
      renderEditor(DRAFT);

      fireEvent.click(screen.getByRole("button", { name: "Publish" }));

      await waitFor(() => expect(push).toHaveBeenCalledWith("/blog/p%201"));
      expect(mockApiFetch.mock.calls).toEqual([["/posts/p%201", { method: "PATCH", json: { status: "published" } }]]);
      expect(screen.getByText("Post published")).toBeInTheDocument();
    });

    it("saving a draft keeps it a draft (no status sent)", async () => {
      mockApiFetch.mockResolvedValue({ id: "p 1", status: "draft", images: [] });
      renderEditor(DRAFT);

      fireEvent.change(bodyBox(), { target: { value: "New body" } });
      fireEvent.click(screen.getByRole("button", { name: "Save draft" }));

      await waitFor(() => expect(screen.getByText("Draft saved")).toBeInTheDocument());
      expect(mockApiFetch.mock.calls).toEqual([["/posts/p%201", { method: "PATCH", json: { content: "New body" } }]]);
    });

    it("a failed publish keeps it a draft with both buttons and shows the error", async () => {
      mockApiFetch.mockRejectedValue(new ApiError(500, "Could not update the post"));
      renderEditor(DRAFT);

      fireEvent.click(screen.getByRole("button", { name: "Publish" }));

      expect(await screen.findByText("Could not update the post")).toBeInTheDocument();
      expect(screen.getByText("This post is currently a draft.")).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Publish" })).toBeEnabled();
      expect(screen.getByRole("button", { name: "Save draft" })).toBeEnabled();
      expect(push).not.toHaveBeenCalled();
    });
  });

  describe("images (BLG-10, GEN-08)", () => {
    const ATTACHED = { id: "i9", url: "/api/uploads/post/new.png", postId: "p 1" };

    it("uploads a chosen image at once (multipart field 'image') and lists it", async () => {
      mockApiFetch.mockResolvedValue(ATTACHED);
      const { container } = renderEditor();

      await chooseImage(container, png("nile.png"));

      const [path, init] = mockApiFetch.mock.calls[0];
      expect(path).toBe("/posts/p%201/images");
      expect((init as ApiFetchInit).method).toBe("POST");
      const body = (init as ApiFetchInit).body as FormData;
      expect([...body.keys()]).toEqual(["image"]);
      expect((body.get("image") as File).name).toBe("nile.png");

      const images = within(screen.getByRole("list", { name: "Images of this post" }));
      expect(images.getByRole("img", { name: "Image 3 of the post" })).toHaveAttribute("src", "/api/uploads/post/new.png");
      expect(screen.getByText("3 / 5 images (JPG or PNG, max 5 MB each)")).toBeInTheDocument();
      expect(screen.getByText("Image nile.png added to the post.")).toBeInTheDocument();
    });

    it("removing an added image asks first; cancelling sends nothing and keeps it", async () => {
      mockApiFetch.mockResolvedValue(ATTACHED);
      const { container } = renderEditor();
      await chooseImage(container, png("nile.png"));
      mockApiFetch.mockClear();

      const dialog = await openDialog(screen.getByRole("button", { name: "Remove image 3 of the post" }));
      expect(dialog).toHaveAccessibleName("Remove this image?");
      fireEvent.click(within(dialog).getByRole("button", { name: "Go back" }));

      await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
      expect(mockApiFetch).not.toHaveBeenCalled();
      expect(screen.getByRole("img", { name: "Image 3 of the post" })).toBeInTheDocument();
    });

    it("confirming calls DELETE /api/posts/<id>/images/<imageId> and the list follows the response", async () => {
      mockApiFetch.mockResolvedValueOnce(ATTACHED).mockResolvedValueOnce({
        message: "Image removed",
        images: [
          { id: "o1", url: "/api/uploads/post/old-1.jpg" },
          { id: "o2", url: "/api/uploads/post/old-2.jpg" },
        ],
      });
      const { container } = renderEditor();
      await chooseImage(container, png("nile.png"));

      const dialog = await openDialog(screen.getByRole("button", { name: "Remove image 3 of the post" }));
      fireEvent.click(within(dialog).getByRole("button", { name: "Remove image" }));

      await waitFor(() => expect(screen.queryByRole("img", { name: "Image 3 of the post" })).not.toBeInTheDocument());
      expect(mockApiFetch.mock.calls[1]).toEqual(["/posts/p%201/images/i9", { method: "DELETE" }]);
      expect(screen.queryByRole("img", { name: /new/ })).not.toBeInTheDocument();
      expect(container.querySelector('img[src="/api/uploads/post/new.png"]')).toBeNull();
      expect(screen.getByText("2 / 5 images (JPG or PNG, max 5 MB each)")).toBeInTheDocument();
      expect(screen.getByText("Image removed from the post.")).toBeInTheDocument();
    });

    it("a failed removal keeps the image and shows the error in the dialog", async () => {
      mockApiFetch.mockResolvedValueOnce(ATTACHED).mockRejectedValueOnce(new ApiError(500, "Could not remove the image"));
      const { container } = renderEditor();
      await chooseImage(container, png("nile.png"));

      const dialog = await openDialog(screen.getByRole("button", { name: "Remove image 3 of the post" }));
      fireEvent.click(within(dialog).getByRole("button", { name: "Remove image" }));

      expect(await within(dialog).findByText("Could not remove the image")).toBeInTheDocument();
      expect(container.querySelector('img[src="/api/uploads/post/new.png"]')).not.toBeNull();
    });

    it.each([
      [413, "Payload Too Large", "nile.png: The image is larger than 5 MB. Choose a smaller JPG or PNG."],
      [415, "Unsupported Media Type", "nile.png: Only JPG and PNG images can be uploaded."],
      [400, "A post can have at most 5 images", "nile.png: A post can have at most 5 images"],
      [500, "Could not attach the image", "nile.png: Could not attach the image"],
    ])("a %p upload error shows a clear message and adds no image", async (status, message, shown) => {
      mockApiFetch.mockRejectedValue(new ApiError(status, message));
      const { container } = renderEditor();

      await chooseImage(container, png("nile.png"));

      expect(screen.getByText(shown)).toBeInTheDocument();
      expect(within(screen.getByRole("list", { name: "Images of this post" })).getAllByRole("img")).toHaveLength(2);
      expect(screen.getByText("2 / 5 images (JPG or PNG, max 5 MB each)")).toBeInTheDocument();
    });
  });

  describe("delete the post (BLG-04, GEN-03)", () => {
    it("asks first, naming the post and the consequence; 'Keep post' sends nothing", async () => {
      renderEditor();
      const dialog = await openDialog(screen.getByRole("button", { name: "Delete post" }));

      expect(dialog).toHaveAccessibleName("Delete this post?");
      expect(dialog).toHaveAccessibleDescription(
        '"Three days in Luxor" will be deleted with its comments and likes. This cannot be undone.',
      );
      fireEvent.click(within(dialog).getByRole("button", { name: "Keep post" }));

      await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
      expect(mockApiFetch).not.toHaveBeenCalled();
      expect(push).not.toHaveBeenCalled();
    });

    it("confirming calls DELETE /api/posts/<id>, disables the buttons while it runs, then goes to my posts", async () => {
      const removal = deferred<unknown>();
      mockApiFetch.mockReturnValue(removal.promise as ReturnType<typeof apiFetch>);
      renderEditor();

      const dialog = await openDialog(screen.getByRole("button", { name: "Delete post" }));
      fireEvent.click(within(dialog).getByRole("button", { name: "Yes, delete post" }));

      expect(mockApiFetch.mock.calls).toEqual([["/posts/p%201", { method: "DELETE" }]]);
      await waitFor(() => expect(within(dialog).getByRole("button", { name: "Yes, delete post" })).toBeDisabled());
      expect(within(dialog).getByRole("button", { name: "Keep post" })).toBeDisabled();
      fireEvent.click(within(dialog).getByRole("button", { name: "Yes, delete post" }));
      expect(mockApiFetch).toHaveBeenCalledTimes(1);

      await act(async () => removal.resolve(undefined));
      expect(push).toHaveBeenCalledWith("/blog/mine");
      expect(screen.getByText("Post deleted")).toBeInTheDocument();
    });

    it("a failed delete keeps the post and shows the error (the dialog stays open to retry, FND-4)", async () => {
      mockApiFetch.mockRejectedValue(new ApiError(500, "Could not delete the post"));
      renderEditor();

      const dialog = await openDialog(screen.getByRole("button", { name: "Delete post" }));
      fireEvent.click(within(dialog).getByRole("button", { name: "Yes, delete post" }));

      expect(await within(dialog).findByText("Could not delete the post")).toBeInTheDocument();
      expect(push).not.toHaveBeenCalled();
      // The modal dialog hides the page from the accessibility tree; the post is still there behind it.
      expect(screen.getByDisplayValue("Three days in Luxor")).toBeInTheDocument();
    });
  });

  describe("access: only the author gets the editor", () => {
    it("another user sees 'Post not found' and no form (a published post is readable by anyone)", () => {
      asUser({ ...AUTHOR, id: "someone-else" });
      renderEditor();

      expect(screen.getByRole("heading", { level: 1, name: "Post not found" })).toBeInTheDocument();
      expect(screen.getByRole("link", { name: "Back to my posts" })).toHaveAttribute("href", "/blog/mine");
      expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Delete post" })).not.toBeInTheDocument();
      expect(PostForm).not.toHaveBeenCalled();
    });

    it("a guest sees no form", () => {
      mockUser.mockReturnValue({ status: "guest", user: null } as unknown as ReturnType<typeof useCurrentUser>);
      renderEditor();
      expect(screen.getByRole("heading", { level: 1, name: "Post not found" })).toBeInTheDocument();
      expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
    });

    it("a deleted author's post (author id null) is never editable", () => {
      renderEditor({ ...PUBLISHED, author: { id: null, name: "Deleted user" } });
      expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
    });

    it("shows the loading state while the current user is being loaded, and no form", () => {
      mockUser.mockReturnValue({ status: "loading", user: null } as unknown as ReturnType<typeof useCurrentUser>);
      renderEditor();
      expect(screen.getByText("Loading your post…")).toBeInTheDocument();
      expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
    });
  });

  describe("accessibility", () => {
    it("has one h1, labelled fields, h2 sections and unique button names", () => {
      renderEditor(DRAFT);

      expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
      expect(titleBox()).toBeRequired();
      expect(bodyBox()).toBeRequired();
      expect(screen.getByRole("heading", { level: 2, name: "Images" })).toBeInTheDocument();
      expect(screen.getByRole("heading", { level: 2, name: "Delete this post" })).toBeInTheDocument();
      const names = screen.getAllByRole("button").map((button) => button.getAttribute("aria-label") ?? button.textContent);
      expect(new Set(names).size).toBe(names.length);
    });
  });

  describe("content safety", () => {
    it("shows HTML or script in the title, body and tags as text", () => {
      const { container } = renderEditor({
        ...PUBLISHED,
        title: "<script>alert(1)</script>",
        content: "<img src=x onerror=alert(1)>",
        tags: ["<b>bold</b>"],
      });

      expect(titleBox()).toHaveValue("<script>alert(1)</script>");
      expect(bodyBox()).toHaveValue("<img src=x onerror=alert(1)>");
      expect(within(screen.getByRole("list", { name: "Tags added" })).getByText("<b>bold</b>")).toBeInTheDocument();
      expect(container.querySelector("script")).toBeNull();
      expect(container.querySelector("b")).toBeNull();
      expect(container.querySelector("img[src=x]")).toBeNull();
    });
  });

  describe("reuse", () => {
    it("uses the shared post form, image upload and confirm dialog", () => {
      renderEditor(DRAFT);
      expect(PostForm).toHaveBeenCalled();
      expect((PostForm as unknown as jest.Mock).mock.calls[0][0]).toMatchObject({
        mode: "edit",
        initialValues: { title: "Three days in Luxor", content: "We started at Karnak.", tags: ["egypt", "history"] },
        initialStatus: "draft",
        statuses: ["draft", "published"],
        hideImages: true,
      });
      // The page's own image section: GEN-08's 5 images per post, counting the 2 the post already has.
      expect((ImageUpload as unknown as jest.Mock).mock.calls.map(([props]) => props)).toContainEqual(
        expect.objectContaining({ maxFiles: 5, currentCount: 2 }),
      );
      expect((ConfirmDialog as unknown as jest.Mock).mock.calls.map(([props]) => props.confirmLabel)).toContain("Yes, delete post");
    });
  });
});
