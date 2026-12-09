import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";

import { ApiError, NETWORK_ERROR_STATUS } from "@/lib/api";

import { PostForm, type PostFormProps } from "./post-form";

// BLG-13 (optional): the shared form's itinerary slot and its attach step, which runs after the post is
// saved and its images are uploaded. The section here is a minimal stand-in that shows the state the form
// gives it; the real section is tested in post-itinerary-field.test.tsx and on both pages.

const onSave = jest.fn<Promise<{ id: string }>, Parameters<PostFormProps["onSave"]>>();
const uploadImage = jest.fn<Promise<void>, [string, File]>();
const attach = jest.fn<Promise<unknown>, [string]>();
const onDone = jest.fn();
const order: string[] = [];

beforeEach(() => {
  order.length = 0;
  onSave.mockReset().mockImplementation(async () => {
    order.push("save");
    return { id: "p1" };
  });
  uploadImage.mockReset().mockImplementation(async (_postId, file) => {
    order.push(`image ${file.name}`);
  });
  attach.mockReset().mockImplementation(async (postId) => {
    order.push(`attach ${postId}`);
  });
  onDone.mockReset();
  Object.assign(URL, { createObjectURL: jest.fn((file: File) => `blob:${file.name}`), revokeObjectURL: jest.fn() });
});

const section: NonNullable<PostFormProps["itinerarySection"]> = ({ disabled, errors }) => (
  <fieldset>
    <legend>Itinerary stand-in</legend>
    <select aria-label="Itinerary" disabled={disabled} defaultValue="it1">
      <option value="it1">Alps</option>
    </select>
    {errors?.itineraryId && <p>{errors.itineraryId.join(" ")}</p>}
  </fieldset>
);

function renderForm(props: Partial<PostFormProps> = {}) {
  return render(
    <PostForm
      mode="create"
      onSave={onSave}
      uploadImage={uploadImage}
      onDone={onDone}
      itinerarySection={section}
      attachItinerary={attach}
      {...props}
    />,
  );
}

function fill() {
  fireEvent.change(screen.getByRole("textbox", { name: /^Title/ }), { target: { value: "Three days in Luxor" } });
  fireEvent.change(screen.getByRole("textbox", { name: /^Body/ }), { target: { value: "We started at Karnak Temple." } });
}

async function chooseImages(container: HTMLElement, names: string[]) {
  const input = container.querySelector<HTMLInputElement>('input[type="file"]');
  await act(async () => {
    fireEvent.change(input!, { target: { files: names.map((name) => new File(["x"], name, { type: "image/png" })) } });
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

const itinerarySelect = () => screen.getByRole("combobox", { name: "Itinerary" });

describe("PostForm without the itinerary props (existing pages and tests unchanged)", () => {
  it("renders no itinerary section and reports exactly { id, status, failedImages }", async () => {
    render(<PostForm mode="create" onSave={onSave} uploadImage={uploadImage} onDone={onDone} />);
    expect(screen.queryByRole("group", { name: "Itinerary stand-in" })).not.toBeInTheDocument();
    fill();
    fireEvent.click(screen.getByRole("button", { name: "Publish" }));

    await waitFor(() => expect(onDone).toHaveBeenCalledTimes(1));
    expect(onDone.mock.calls[0][0]).toStrictEqual({ id: "p1", status: "published", failedImages: [] });
    expect(attach).not.toHaveBeenCalled();
  });
});

describe("BLG-13: attaching the chosen itinerary after the post is saved", () => {
  it("the section sits after the tags and before the images, and is usable before saving", () => {
    renderForm();
    const section = screen.getByRole("group", { name: "Itinerary stand-in" });
    const images = screen.getByRole("group", { name: "Images (optional)" });
    expect(screen.getByRole("textbox", { name: /^Tags/ }).compareDocumentPosition(section) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(section.compareDocumentPosition(images) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(itinerarySelect()).toBeEnabled();
  });

  it("saves the post, uploads its images, then attaches with the new post's id, and only then finishes", async () => {
    const { container } = renderForm();
    fill();
    await chooseImages(container, ["a.png"]);
    fireEvent.click(screen.getByRole("button", { name: "Publish" }));

    await waitFor(() => expect(onDone).toHaveBeenCalledTimes(1));
    expect(order).toEqual(["save", "image a.png", "attach p1"]);
    expect(onDone.mock.calls[0][0]).toStrictEqual({ id: "p1", status: "published", failedImages: [] });
  });

  it("while attaching: says so, locks the section, and a second click sends nothing", async () => {
    const pending = deferred<unknown>();
    attach.mockReturnValue(pending.promise);
    renderForm();
    fill();
    fireEvent.click(screen.getByRole("button", { name: "Save draft" }));

    expect(await screen.findByText("Attaching the itinerary…")).toHaveAttribute("aria-live", "polite");
    expect(itinerarySelect()).toBeDisabled();
    expect(screen.queryByRole("button", { name: "Save draft" })).not.toBeInTheDocument();
    await act(async () => pending.resolve({ postId: "p1", itineraryId: "it1" }));

    expect(onSave).toHaveBeenCalledTimes(1);
    expect(attach).toHaveBeenCalledTimes(1);
    expect(onDone.mock.calls[0][0]).toStrictEqual({ id: "p1", status: "draft", failedImages: [] });
  });

  it("a failed attach keeps the saved post: Retry repeats only the attach, never the save or the uploads", async () => {
    attach.mockRejectedValueOnce(new ApiError(500, "Could not update the post"));
    const { container } = renderForm();
    fill();
    await chooseImages(container, ["a.png"]);
    fireEvent.click(screen.getByRole("button", { name: "Publish" }));

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Your post is published, but the itinerary was not attached.");
    expect(alert).toHaveTextContent("We couldn't attach the itinerary. Please try again.");
    expect(onDone).not.toHaveBeenCalled();

    fireEvent.click(within(alert).getByRole("button", { name: "Retry attaching the itinerary" }));
    await waitFor(() => expect(onDone).toHaveBeenCalledTimes(1));
    expect(onSave).toHaveBeenCalledTimes(1);
    expect(uploadImage).toHaveBeenCalledTimes(1);
    expect(attach.mock.calls).toEqual([["p1"], ["p1"]]);
    expect(order).toEqual(["save", "image a.png", "attach p1"]);
    expect(onDone.mock.calls[0][0]).toStrictEqual({ id: "p1", status: "published", failedImages: [] });
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("Retry is disabled while it runs, so a double click attaches once", async () => {
    const retry = deferred<unknown>();
    attach.mockRejectedValueOnce(new ApiError(503, "Service unavailable")).mockReturnValueOnce(retry.promise);
    renderForm();
    fill();
    fireEvent.click(screen.getByRole("button", { name: "Publish" }));

    const button = await screen.findByRole("button", { name: "Retry attaching the itinerary" });
    fireEvent.click(button);
    fireEvent.click(button);
    expect(await screen.findByRole("button", { name: /Attaching…/ })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Continue without it" })).toBeDisabled();
    await act(async () => retry.resolve({}));

    expect(attach).toHaveBeenCalledTimes(2);
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it("'Continue without it' finishes with itineraryNotAttached and sends nothing more", async () => {
    attach.mockRejectedValue(new ApiError(NETWORK_ERROR_STATUS, "We couldn't reach the server."));
    renderForm();
    fill();
    fireEvent.click(screen.getByRole("button", { name: "Save draft" }));

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Your post is saved as a draft, but the itinerary was not attached.");
    expect(alert).toHaveTextContent("We couldn't reach the server.");
    fireEvent.click(within(alert).getByRole("button", { name: "Continue without it" }));

    expect(onDone.mock.calls[0][0]).toStrictEqual({ id: "p1", status: "draft", failedImages: [], itineraryNotAttached: true });
    expect(onSave).toHaveBeenCalledTimes(1);
    expect(attach).toHaveBeenCalledTimes(1);
  });

  it.each([
    [403, "You can only attach your own itineraries to your own posts. Choose another itinerary."],
    [404, "This itinerary or post no longer exists. Choose another itinerary."],
    [401, "Your session has expired. Log in again, then attach the itinerary."],
  ])("%p: a friendly message, and the section can be used again to choose another itinerary", async (status, message) => {
    attach.mockRejectedValue(new ApiError(status, "Backend text"));
    renderForm();
    fill();
    fireEvent.click(screen.getByRole("button", { name: "Publish" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(message);
    expect(itinerarySelect()).toBeEnabled();
    expect(screen.getByRole("textbox", { name: /^Title/ })).toBeDisabled();
  });

  it("GEN-02: a 400 passes the itineraryId field errors to the section", async () => {
    attach.mockRejectedValue(
      new ApiError(400, "Validation failed", { itineraryId: ["Itinerary id must be a valid id, or null to remove the itinerary"] }),
    );
    renderForm();
    fill();
    fireEvent.click(screen.getByRole("button", { name: "Publish" }));

    expect(await screen.findByText("Itinerary id must be a valid id, or null to remove the itinerary")).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent("This itinerary can't be attached. Check the itinerary field, then try again.");
  });

  it("after 'Continue without them' for failed images, the itinerary is still attached and both are reported", async () => {
    uploadImage.mockRejectedValueOnce(new ApiError(500, "Could not store the image"));
    const { container } = renderForm();
    fill();
    await chooseImages(container, ["bad.png"]);
    fireEvent.click(screen.getByRole("button", { name: "Publish" }));

    fireEvent.click(await screen.findByRole("button", { name: "Continue without them" }));
    await waitFor(() => expect(onDone).toHaveBeenCalledTimes(1));
    expect(order).toEqual(["save", "attach p1"]);
    expect(onDone.mock.calls[0][0]).toStrictEqual({ id: "p1", status: "published", failedImages: ["bad.png"] });
  });

  it("the image-failure panel is replaced by the attach panel, never both at once", async () => {
    uploadImage.mockRejectedValueOnce(new ApiError(500, "Could not store the image"));
    attach.mockRejectedValueOnce(new ApiError(500, "x"));
    const { container } = renderForm();
    fill();
    await chooseImages(container, ["bad.png"]);
    fireEvent.click(screen.getByRole("button", { name: "Publish" }));
    fireEvent.click(await screen.findByRole("button", { name: "Continue without them" }));

    expect(await screen.findByRole("button", { name: "Retry attaching the itinerary" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Retry failed uploads" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Continue without it" }));
    expect(onDone.mock.calls[0][0]).toStrictEqual({
      id: "p1",
      status: "published",
      failedImages: ["bad.png"],
      itineraryNotAttached: true,
    });
  });

  it("a failed save attaches nothing", async () => {
    onSave.mockRejectedValue(new ApiError(503, "Service unavailable"));
    renderForm();
    fill();
    fireEvent.click(screen.getByRole("button", { name: "Publish" }));

    expect(await screen.findByText("Service unavailable")).toBeInTheDocument();
    expect(attach).not.toHaveBeenCalled();
    expect(itinerarySelect()).toBeEnabled();
  });
});
