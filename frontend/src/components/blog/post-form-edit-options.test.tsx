import { fireEvent, render, screen, waitFor } from "@testing-library/react";

import { PostForm, type PostFormProps } from "./post-form";

// BLG-6 additions to the shared form (optional props; /blog/new passes none of them and is unchanged).

const onSave = jest.fn<Promise<{ id: string }>, Parameters<PostFormProps["onSave"]>>();
const uploadImage = jest.fn<Promise<unknown>, [string, File]>();
const onDone = jest.fn();

beforeEach(() => {
  onSave.mockReset().mockResolvedValue({ id: "p1" });
  uploadImage.mockReset().mockResolvedValue({ id: "i1", url: "/api/uploads/post/1.png", postId: "p1" });
  onDone.mockReset();
});

const PUBLISHED: Partial<PostFormProps> = {
  mode: "edit",
  initialValues: { title: "Old title", content: "Old body", tags: [] },
  initialStatus: "published",
};

function renderForm(props: Partial<PostFormProps> = {}) {
  return render(<PostForm mode="create" onSave={onSave} uploadImage={uploadImage} onDone={onDone} {...props} />);
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((res) => (resolve = res));
  return { promise, resolve };
}

describe("PostForm options for the edit page (BLG-04, BLG-6)", () => {
  it("shows both save buttons and the image section by default, as on /blog/new", () => {
    renderForm();
    expect(screen.getByRole("button", { name: "Save draft" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Publish" })).toBeInTheDocument();
    expect(screen.getByRole("group", { name: "Images (optional)" })).toBeVisible();
  });

  it("statuses ['published']: only one save button, which saves as published, never as a draft", async () => {
    renderForm({ ...PUBLISHED, statuses: ["published"], labels: { publish: "Save changes" } });

    expect(screen.queryByRole("button", { name: "Save draft" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));

    await waitFor(() => expect(onDone).toHaveBeenCalledWith({ id: "p1", status: "published", failedImages: [] }));
    expect(onSave).toHaveBeenCalledWith({ title: "Old title", content: "Old body", tags: [] }, "published");
  });

  it("statuses ['draft']: only the draft button", () => {
    renderForm({ statuses: ["draft"] });
    expect(screen.getByRole("button", { name: "Save draft" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Publish" })).not.toBeInTheDocument();
  });

  it("saving changes to a published post says so, not 'publishing'", async () => {
    const save = deferred<{ id: string }>();
    onSave.mockReturnValueOnce(save.promise);
    renderForm({ ...PUBLISHED, statuses: ["published"], labels: { publish: "Save changes" } });

    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
    expect(screen.getByRole("status")).toHaveTextContent("Saving your changes…");
    expect(screen.getByRole("button", { name: "Saving…" })).toBeDisabled();
    expect(screen.queryByText(/Publishing/)).not.toBeInTheDocument();

    save.resolve({ id: "p1" });
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("Your changes are saved."));
    expect(screen.queryByText("Your post is published.")).not.toBeInTheDocument();
  });

  it("publishing a draft in edit mode still says it is publishing", async () => {
    renderForm({ ...PUBLISHED, initialStatus: "draft" });
    fireEvent.click(screen.getByRole("button", { name: "Publish" }));
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("Your post is published."));
  });

  it("hideImages hides the form's own image section (the edit page manages images itself)", () => {
    renderForm({ ...PUBLISHED, hideImages: true });
    expect(screen.queryByRole("group", { name: "Images (optional)" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Add images" })).not.toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: /^Title/ })).toBeInTheDocument();
  });
});
