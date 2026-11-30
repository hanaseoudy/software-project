import { act, fireEvent, render, screen } from "@testing-library/react";
import { ApiError } from "@/lib/api";
import { ImageUpload } from "./image-upload";

const imageFile = (name: string) =>
  new File(["image"], name, { type: "image/png" });

function selectFiles(container: HTMLElement, files: File[]) {
  const input = container.querySelector<HTMLInputElement>('input[type="file"]');
  if (!input) throw new Error("Image upload file input was not rendered.");
  fireEvent.change(input, { target: { files } });
}

const uploadProps = {
  maxFiles: 5,
  currentCount: 0,
  upload: jest.fn<Promise<void>, [File]>(),
};

beforeEach(() => {
  uploadProps.upload.mockReset();
});

test("shows an ApiError message next to its file name", async () => {
  const upload = jest
    .fn<Promise<void>, [File]>()
    .mockRejectedValue(new ApiError(400, "The server rejected this image."));
  const { container } = render(
    <ImageUpload {...uploadProps} upload={upload} />,
  );

  selectFiles(container, [imageFile("rejected.png")]);

  expect(
    await screen.findByText(
      "rejected.png: The server rejected this image.",
    ),
  ).toBeInTheDocument();
});

test("shows fallback text for a non-ApiError failure", async () => {
  const upload = jest
    .fn<Promise<void>, [File]>()
    .mockRejectedValue(new Error("network details"));
  const { container } = render(
    <ImageUpload {...uploadProps} upload={upload} />,
  );

  selectFiles(container, [imageFile("offline.png")]);

  expect(
    await screen.findByText(
      "offline.png: Upload failed. Please try again.",
    ),
  ).toBeInTheDocument();
});

test("does not call onDone when every upload fails", async () => {
  const upload = jest
    .fn<Promise<void>, [File]>()
    .mockRejectedValue(new Error("offline"));
  const onDone = jest.fn();
  const { container } = render(
    <ImageUpload {...uploadProps} upload={upload} onDone={onDone} />,
  );

  selectFiles(container, [imageFile("first.png"), imageFile("second.png")]);

  expect(await screen.findByRole("alert")).toBeInTheDocument();
  expect(onDone).not.toHaveBeenCalled();
});

test("disables the button when the image limit is reached", () => {
  render(
    <ImageUpload
      {...uploadProps}
      currentCount={5}
    />,
  );

  expect(screen.getByRole("button", { name: "Add images" })).toBeDisabled();
});

test("disables the button while a file is uploading", async () => {
  let resolveUpload!: () => void;
  const pendingUpload = new Promise<void>((resolve) => {
    resolveUpload = resolve;
  });
  const upload = jest.fn<Promise<void>, [File]>(() => pendingUpload);
  const { container } = render(
    <ImageUpload {...uploadProps} upload={upload} />,
  );

  selectFiles(container, [imageFile("pending.png")]);

  expect(screen.getByRole("button", { name: "Uploading…" })).toBeDisabled();
  await act(async () => {
    resolveUpload();
    await pendingUpload;
  });
  expect(screen.getByRole("button", { name: "Add images" })).toBeEnabled();
});

test("continues after one file fails and calls onDone after another succeeds", async () => {
  const upload = jest
    .fn<Promise<void>, [File]>()
    .mockRejectedValueOnce(new ApiError(400, "Rejected by the server."))
    .mockResolvedValueOnce(undefined);
  const onDone = jest.fn();
  const { container } = render(
    <ImageUpload {...uploadProps} upload={upload} onDone={onDone} />,
  );
  const failedFile = imageFile("failed.png");
  const successfulFile = imageFile("successful.png");

  selectFiles(container, [failedFile, successfulFile]);

  expect(
    await screen.findByText("failed.png: Rejected by the server."),
  ).toBeInTheDocument();
  expect(upload).toHaveBeenNthCalledWith(1, failedFile);
  expect(upload).toHaveBeenNthCalledWith(2, successfulFile);
  expect(onDone).toHaveBeenCalledTimes(1);
});
