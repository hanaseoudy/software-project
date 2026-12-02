import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";

import { ApiError } from "@/lib/api";

import { PostForm, type PostFormProps } from "./post-form";

const onSave = jest.fn<Promise<{ id: string }>, Parameters<PostFormProps["onSave"]>>();
const uploadImage = jest.fn<Promise<void>, [string, File]>();
const onDone = jest.fn();

beforeEach(() => {
  onSave.mockReset().mockResolvedValue({ id: "p1" });
  uploadImage.mockReset().mockResolvedValue(undefined);
  onDone.mockReset();
  Object.assign(URL, { createObjectURL: jest.fn((file: File) => `blob:${file.name}`), revokeObjectURL: jest.fn() });
});

function renderForm(props: Partial<PostFormProps> = {}) {
  return render(<PostForm mode="create" onSave={onSave} uploadImage={uploadImage} onDone={onDone} {...props} />);
}

const titleBox = () => screen.getByRole("textbox", { name: /^Title/ });
const bodyBox = () => screen.getByRole("textbox", { name: /^Body/ });
const tagBox = () => screen.getByRole("textbox", { name: /^Tags/ });

function fill(title = "Three days in Luxor", body = "We started at Karnak Temple.") {
  fireEvent.change(titleBox(), { target: { value: title } });
  fireEvent.change(bodyBox(), { target: { value: body } });
}

function typeTag(text: string, key = "Enter") {
  fireEvent.change(tagBox(), { target: { value: text } });
  fireEvent.keyDown(tagBox(), { key });
}

function image(name: string, type = "image/png", size = 1024): File {
  const file = new File(["x"], name, { type });
  Object.defineProperty(file, "size", { value: size });
  return file;
}

async function chooseImages(container: HTMLElement, files: File[]) {
  const input = container.querySelector<HTMLInputElement>('input[type="file"]');
  await act(async () => {
    fireEvent.change(input!, { target: { files } });
  });
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

const chosen = () => within(screen.getByRole("list", { name: "Chosen images" }));

describe("PostForm (BLG-01, BLG-08, BLG-10, GEN-08, GEN-02)", () => {
  it("shows title, body, tags with a 0/5 counter, images and both buttons", () => {
    renderForm({ cancelHref: "/blog/mine" });
    expect(titleBox()).toBeRequired();
    expect(bodyBox()).toBeRequired();
    expect(tagBox()).toHaveAccessibleDescription(/0\/5 tags/);
    expect(screen.getByRole("group", { name: "Images (optional)" })).toBeInTheDocument();
    expect(screen.getByText("0 / 5 images (JPG or PNG, max 5 MB each)")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Save draft" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Publish" })).toBeEnabled();
    expect(screen.getByRole("link", { name: "Cancel" })).toHaveAttribute("href", "/blog/mine");
  });

  describe("validation mirrors the backend and sends nothing while invalid", () => {
    it("BLG-01: requires title and body, with field messages and focus on the first invalid field", () => {
      renderForm();
      fireEvent.click(screen.getByRole("button", { name: "Publish" }));

      expect(titleBox()).toHaveAttribute("aria-invalid", "true");
      expect(titleBox()).toHaveAccessibleDescription(/Title is required/);
      expect(bodyBox()).toHaveAccessibleDescription(/Body is required/);
      expect(titleBox()).toHaveFocus();
      expect(screen.getByText("Please fix the highlighted fields.")).toBeInTheDocument();
      expect(onSave).not.toHaveBeenCalled();
    });

    it("treats a title or body of spaces as empty and focuses the body when only it is missing", () => {
      renderForm();
      fill("Luxor", "   ");
      fireEvent.click(screen.getByRole("button", { name: "Save draft" }));
      expect(bodyBox()).toHaveFocus();
      expect(titleBox()).not.toHaveAttribute("aria-invalid");
      expect(onSave).not.toHaveBeenCalled();
    });

    it("accepts a 200-character title and refuses 201 characters", async () => {
      renderForm();
      fill("t".repeat(201));
      fireEvent.click(screen.getByRole("button", { name: "Publish" }));
      expect(titleBox()).toHaveAccessibleDescription(/Title must be at most 200 characters/);
      expect(onSave).not.toHaveBeenCalled();

      fill("t".repeat(200));
      fireEvent.click(screen.getByRole("button", { name: "Publish" }));
      await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
    });

    it("BLG-08: adds tags with Enter or a comma, trimmed and lowercase, and counts them", () => {
      renderForm();
      typeTag("  Egypt ");
      typeTag("History", ",");
      const added = within(screen.getByRole("list", { name: "Tags added" }));
      expect(added.getAllByRole("listitem").map((li) => li.textContent)).toEqual(["egypt", "history"]);
      expect(tagBox()).toHaveValue("");
      expect(tagBox()).toHaveAccessibleDescription(/2\/5 tags/);
    });

    it("BLG-08: keeps one copy of a duplicate tag, as the backend does", () => {
      renderForm();
      typeTag("egypt");
      typeTag("EGYPT");
      expect(within(screen.getByRole("list", { name: "Tags added" })).getAllByRole("listitem")).toHaveLength(1);
      expect(screen.getByText('"egypt" is already added.')).toBeInTheDocument();
      expect(tagBox()).not.toHaveAttribute("aria-invalid");
    });

    it("BLG-08: accepts a 30-character tag and refuses 31 characters", () => {
      renderForm();
      typeTag("a".repeat(31));
      expect(tagBox()).toHaveAccessibleDescription(/Each tag must be at most 30 characters/);
      expect(screen.queryByRole("list", { name: "Tags added" })).not.toBeInTheDocument();

      typeTag("a".repeat(30));
      expect(within(screen.getByRole("list", { name: "Tags added" })).getAllByRole("listitem")).toHaveLength(1);
      expect(tagBox()).not.toHaveAttribute("aria-invalid");
    });

    it("BLG-08: blocks a 6th tag", () => {
      renderForm();
      ["a", "b", "c", "d", "e"].forEach((tag) => typeTag(tag));
      typeTag("f");
      expect(within(screen.getByRole("list", { name: "Tags added" })).getAllByRole("listitem")).toHaveLength(5);
      expect(tagBox()).toHaveAccessibleDescription(/A post can have at most 5 tags/);
      expect(tagBox()).toHaveAccessibleDescription(/5\/5 tags/);
    });

    it("blocks saving when a typed but invalid tag is still in the tag box", () => {
      renderForm();
      fill();
      fireEvent.change(tagBox(), { target: { value: "x".repeat(31) } });
      fireEvent.click(screen.getByRole("button", { name: "Publish" }));
      expect(tagBox()).toHaveFocus();
      expect(onSave).not.toHaveBeenCalled();
    });

    it("GEN-08: rejects images that are not JPG/PNG, over 5 MB or beyond 5, with a message per file", async () => {
      const { container } = renderForm();
      await chooseImages(container, [
        image("map.gif", "image/gif"),
        image("huge.png", "image/png", 5 * 1024 * 1024 + 1),
        image("max.jpg", "image/jpeg", 5 * 1024 * 1024),
      ]);
      expect(screen.getByText("map.gif: only JPG or PNG images are allowed.")).toBeInTheDocument();
      expect(screen.getByText("huge.png: file is larger than 5 MB.")).toBeInTheDocument();
      expect(chosen().getAllByRole("listitem")).toHaveLength(1);
      expect(chosen().getByText("max.jpg")).toBeInTheDocument();

      await chooseImages(container, [1, 2, 3, 4, 5].map((n) => image(`p${n}.png`)));
      expect(screen.getByText("You can add only 4 more images (max 5).")).toBeInTheDocument();
      expect(chosen().getAllByRole("listitem")).toHaveLength(1);
    });

    it("shows a preview of each chosen image, removable before saving, and releases its object URL", async () => {
      const { container } = renderForm();
      await chooseImages(container, [image("nile.png")]);
      expect(screen.getByRole("img", { name: "Preview of nile.png" })).toHaveAttribute("src", "blob:nile.png");

      fireEvent.click(screen.getByRole("button", { name: "Remove nile.png" }));
      expect(screen.queryByRole("list", { name: "Chosen images" })).not.toBeInTheDocument();
      expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:nile.png");
    });

    it("releases the previews still shown when the form closes", async () => {
      const { container, unmount } = renderForm();
      await chooseImages(container, [image("a.png"), image("b.png")]);
      expect(URL.revokeObjectURL).not.toHaveBeenCalled();
      unmount();
      expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:a.png");
      expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:b.png");
    });
  });

  describe("saving", () => {
    it("Save draft and Publish send the trimmed values with their status", async () => {
      renderForm();
      fill("  Luxor  ", "  Karnak  ");
      typeTag("egypt");
      fireEvent.click(screen.getByRole("button", { name: "Save draft" }));
      await waitFor(() => expect(onDone).toHaveBeenCalled());
      expect(onSave).toHaveBeenCalledWith({ title: "Luxor", content: "Karnak", tags: ["egypt"] }, "draft");
      expect(onDone).toHaveBeenCalledWith({ id: "p1", status: "draft", failedImages: [] });
    });

    it("adds a valid tag still in the tag box when saving", async () => {
      renderForm();
      fill();
      fireEvent.change(tagBox(), { target: { value: "Aswan" } });
      fireEvent.click(screen.getByRole("button", { name: "Publish" }));
      await waitFor(() => expect(onSave).toHaveBeenCalled());
      expect(onSave.mock.calls[0]).toEqual([{ title: "Three days in Luxor", content: "We started at Karnak Temple.", tags: ["aswan"] }, "published"]);
    });

    it("uploads the chosen images one at a time, after the post is saved, to the new post", async () => {
      const first = deferred<void>();
      uploadImage.mockReturnValueOnce(first.promise).mockResolvedValueOnce(undefined);
      const { container } = renderForm();
      fill();
      await chooseImages(container, [image("a.png"), image("b.jpg", "image/jpeg")]);
      fireEvent.click(screen.getByRole("button", { name: "Publish" }));

      await waitFor(() => expect(uploadImage).toHaveBeenCalledTimes(1));
      expect(uploadImage).toHaveBeenNthCalledWith(1, "p1", expect.objectContaining({ name: "a.png" }));
      expect(screen.getByRole("status")).toHaveTextContent("Uploading image 1 of 2…");
      await act(async () => first.resolve());
      await waitFor(() => expect(uploadImage).toHaveBeenCalledTimes(2));
      expect(uploadImage).toHaveBeenNthCalledWith(2, "p1", expect.objectContaining({ name: "b.jpg" }));
      await waitFor(() => expect(onDone).toHaveBeenCalledWith({ id: "p1", status: "published", failedImages: [] }));
      expect(onSave.mock.invocationCallOrder[0]).toBeLessThan(uploadImage.mock.invocationCallOrder[0]);
    });

    it("prevents double submits and disables both buttons while saving", async () => {
      const pending = deferred<{ id: string }>();
      onSave.mockReturnValueOnce(pending.promise);
      renderForm();
      fill();
      fireEvent.click(screen.getByRole("button", { name: "Publish" }));
      fireEvent.click(screen.getByRole("button", { name: /Publishing/ }));
      fireEvent.click(screen.getByRole("button", { name: "Save draft" }));

      expect(onSave).toHaveBeenCalledTimes(1);
      expect(screen.getByRole("button", { name: /Publishing/ })).toBeDisabled();
      expect(screen.getByRole("button", { name: "Save draft" })).toBeDisabled();
      expect(screen.getByRole("status")).toHaveTextContent("Publishing your post…");
      expect(screen.getByRole("textbox", { name: /^Title/ }).closest("form")).toHaveAttribute("aria-busy", "true");
      await act(async () => pending.resolve({ id: "p1" }));
      await waitFor(() => expect(onDone).toHaveBeenCalledTimes(1));
    });
  });

  describe("partial upload failure", () => {
    it("keeps the saved post, lists the failed image, retries only it and never saves the post again", async () => {
      uploadImage
        .mockResolvedValueOnce(undefined)
        .mockRejectedValueOnce(new ApiError(400, "Only JPG and PNG images are allowed"))
        .mockResolvedValueOnce(undefined);
      const { container } = renderForm();
      fill();
      await chooseImages(container, [image("ok.png"), image("bad.png")]);
      fireEvent.click(screen.getByRole("button", { name: "Save draft" }));

      const alert = await screen.findByText(/Your post is saved as a draft, but these images were not uploaded/);
      const panel = alert.closest("[role=alert]") as HTMLElement;
      expect(within(panel).getByText("bad.png: Only JPG and PNG images are allowed")).toBeInTheDocument();
      expect(within(panel).queryByText(/ok\.png/)).not.toBeInTheDocument();
      expect(onDone).not.toHaveBeenCalled();
      expect(screen.queryByRole("button", { name: "Save draft" })).not.toBeInTheDocument();
      expect(titleBox()).toHaveValue("Three days in Luxor");

      fireEvent.click(within(panel).getByRole("button", { name: "Retry failed uploads" }));
      await waitFor(() => expect(onDone).toHaveBeenCalledWith({ id: "p1", status: "draft", failedImages: [] }));
      expect(uploadImage).toHaveBeenCalledTimes(3);
      expect(uploadImage.mock.calls[2]).toEqual(["p1", expect.objectContaining({ name: "bad.png" })]);
      expect(onSave).toHaveBeenCalledTimes(1);
    });

    it("'Continue without them' finishes with the names of the images left out", async () => {
      uploadImage.mockRejectedValue(new ApiError(413, "The image is larger than 5 MB"));
      const { container } = renderForm();
      fill();
      await chooseImages(container, [image("big.png")]);
      fireEvent.click(screen.getByRole("button", { name: "Publish" }));

      fireEvent.click(await screen.findByRole("button", { name: "Continue without them" }));
      expect(onDone).toHaveBeenCalledWith({ id: "p1", status: "published", failedImages: ["big.png"] });
      expect(onSave).toHaveBeenCalledTimes(1);
    });
  });

  describe("save failures keep all input", () => {
    async function failWith(error: unknown) {
      onSave.mockRejectedValueOnce(error);
      const { container } = renderForm();
      fill();
      typeTag("egypt");
      await chooseImages(container, [image("nile.png")]);
      fireEvent.click(screen.getByRole("button", { name: "Publish" }));
      await waitFor(() => expect(screen.getByRole("button", { name: "Publish" })).toBeEnabled());
      expect(titleBox()).toHaveValue("Three days in Luxor");
      expect(bodyBox()).toHaveValue("We started at Karnak Temple.");
      expect(within(screen.getByRole("list", { name: "Tags added" })).getByText("egypt")).toBeInTheDocument();
      expect(chosen().getByText("nile.png")).toBeInTheDocument();
      expect(uploadImage).not.toHaveBeenCalled();
      expect(onDone).not.toHaveBeenCalled();
    }

    it("GEN-02: shows the backend's 400 field errors next to their fields", async () => {
      await failWith(
        new ApiError(400, "Validation failed", { title: ["Title must be at most 200 characters"], "tags.0": ["Tags cannot be empty"] }),
      );
      expect(titleBox()).toHaveAccessibleDescription(/Title must be at most 200 characters/);
      expect(tagBox()).toHaveAccessibleDescription(/Tags cannot be empty/);
      expect(titleBox()).toHaveFocus();
    });

    it("shows a 400 error about another field in the form message", async () => {
      await failWith(new ApiError(400, "Validation failed", { status: ["Status must be draft or published"] }));
      expect(screen.getByText("Status must be draft or published")).toBeInTheDocument();
    });

    it("tells the user to log in again on 401", async () => {
      await failWith(new ApiError(401, "Not authenticated"));
      expect(screen.getByText("Your session has expired. Log in again, then save your post.")).toBeInTheDocument();
    });

    it("shows the backend's message on a server or network error", async () => {
      await failWith(new ApiError(500, "Could not create the post"));
      expect(screen.getByText("Could not create the post")).toBeInTheDocument();
    });

    it("shows a generic message for an unexpected error", async () => {
      await failWith(new TypeError("boom"));
      expect(screen.getByText("We couldn't save your post. Please try again.")).toBeInTheDocument();
    });
  });

  describe("unsaved changes", () => {
    const leave = () => {
      const event = new Event("beforeunload", { cancelable: true });
      window.dispatchEvent(event);
      return event.defaultPrevented;
    };

    it("warns only when the form has changes and is not saving, and not after success", async () => {
      const pending = deferred<{ id: string }>();
      onSave.mockReturnValueOnce(pending.promise);
      renderForm();
      expect(leave()).toBe(false);

      fill();
      expect(leave()).toBe(true);

      fireEvent.click(screen.getByRole("button", { name: "Publish" }));
      expect(leave()).toBe(false);
      await act(async () => pending.resolve({ id: "p1" }));
      await waitFor(() => expect(onDone).toHaveBeenCalled());
      expect(leave()).toBe(false);
    });
  });

  describe("accessibility and content safety", () => {
    it("adds and removes tags with the keyboard and announces it", () => {
      renderForm();
      typeTag("luxor");
      expect(screen.getByText('Added tag "luxor".')).toBeInTheDocument();
      const remove = screen.getByRole("button", { name: "Remove tag luxor" });
      remove.focus();
      fireEvent.click(remove);
      expect(screen.queryByRole("list", { name: "Tags added" })).not.toBeInTheDocument();
      expect(screen.getByText('Removed tag "luxor".')).toHaveAttribute("aria-live", "polite");
      expect(tagBox()).toHaveFocus();
    });

    it("has a polite live status region", () => {
      renderForm();
      expect(screen.getByRole("status")).toHaveAttribute("aria-live", "polite");
    });

    it("sends and shows text with HTML characters as plain text", async () => {
      const { container } = renderForm();
      fill("<script>alert(1)</script>", "<b>bold</b> & more");
      typeTag("<i>x</i>");
      expect(within(screen.getByRole("list", { name: "Tags added" })).getByText("<i>x</i>")).toBeInTheDocument();
      expect(container.querySelector("script, b, i")).toBeNull();
      fireEvent.click(screen.getByRole("button", { name: "Publish" }));
      await waitFor(() => expect(onSave).toHaveBeenCalled());
      expect(onSave.mock.calls[0][0]).toEqual({
        title: "<script>alert(1)</script>",
        content: "<b>bold</b> & more",
        tags: ["<i>x</i>"],
      });
    });
  });

  describe("edit mode (for BLG-6)", () => {
    it("starts from the post's values, counts attached images and saves through the given handlers", async () => {
      onSave.mockResolvedValueOnce({ id: "p9" });
      const { container } = renderForm({
        mode: "edit",
        initialValues: { title: "Old title", content: "Old body", tags: ["egypt"] },
        initialStatus: "draft",
        existingImages: [
          { id: "i1", url: "/api/uploads/post/1.jpg" },
          { id: "i2", url: "/api/uploads/post/2.jpg" },
        ],
        labels: { draft: "Save changes", publish: "Save and publish" },
      });

      expect(screen.getByText("This post is currently a draft.")).toBeInTheDocument();
      expect(titleBox()).toHaveValue("Old title");
      expect(bodyBox()).toHaveValue("Old body");
      expect(within(screen.getByRole("list", { name: "Tags added" })).getByText("egypt")).toBeInTheDocument();
      expect(screen.getByRole("img", { name: "Attached image 2" })).toHaveAttribute("src", "/api/uploads/post/2.jpg");
      expect(screen.getByText("2 / 5 images (JPG or PNG, max 5 MB each)")).toBeInTheDocument();

      await chooseImages(container, [1, 2, 3, 4].map((n) => image(`n${n}.png`)));
      expect(screen.getByText("You can add only 3 more images (max 5).")).toBeInTheDocument();
      await chooseImages(container, [image("new.png")]);

      fireEvent.change(titleBox(), { target: { value: "New title" } });
      fireEvent.click(screen.getByRole("button", { name: "Save and publish" }));
      await waitFor(() => expect(onDone).toHaveBeenCalledWith({ id: "p9", status: "published", failedImages: [] }));
      expect(onSave).toHaveBeenCalledWith({ title: "New title", content: "Old body", tags: ["egypt"] }, "published");
      expect(uploadImage).toHaveBeenCalledWith("p9", expect.objectContaining({ name: "new.png" }));
    });

    it("does not warn about leaving when nothing was changed", () => {
      renderForm({ mode: "edit", initialValues: { title: "Old", content: "Body", tags: ["a"] } });
      const event = new Event("beforeunload", { cancelable: true });
      window.dispatchEvent(event);
      expect(event.defaultPrevented).toBe(false);
    });
  });
});
