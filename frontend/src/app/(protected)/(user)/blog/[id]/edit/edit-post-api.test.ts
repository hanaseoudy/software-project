/**
 * @jest-environment node
 */
// Node environment: real fetch API classes (Response, FormData, File) for the real apiFetch, with a
// minimal `window` stub, as in components/blog/post-api.test.ts.

import { uploadPostImage } from "@/components/blog";
import { ApiError } from "@/lib/api";

import { deletePost, postChanges, removePostImage, updatePost, uploadErrorFor } from "./edit-post-api";

const fetchMock = jest.fn<Promise<Response>, [RequestInfo | URL, RequestInit?]>();

beforeEach(() => {
  fetchMock.mockReset();
  global.fetch = fetchMock as unknown as typeof fetch;
  (globalThis as unknown as { window: unknown }).window = {
    location: { pathname: "/blog/p1/edit", search: "", assign: jest.fn() },
  };
});

afterAll(() => {
  delete (globalThis as { window?: unknown }).window;
});

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

describe("edit page calls (BLG-04, BLG-08, BLG-10)", () => {
  it("BLG-04: PATCH /api/posts/:id sends the changes as JSON with the login cookie, the id encoded once", async () => {
    fetchMock.mockResolvedValue(json(200, { id: "p 1", status: "published", images: [] }));

    await expect(updatePost("p 1", { title: "New", status: "published" })).resolves.toMatchObject({ id: "p 1" });

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("/api/posts/p%201");
    expect(init?.method).toBe("PATCH");
    expect(init?.credentials).toBe("include");
    expect(new Headers(init?.headers).get("Content-Type")).toBe("application/json");
    expect(JSON.parse(String(init?.body))).toEqual({ title: "New", status: "published" });
  });

  it("BLG-04: DELETE /api/posts/:id resolves on 204 with no body", async () => {
    fetchMock.mockResolvedValue(new Response(null, { status: 204 }));
    await expect(deletePost("p/1")).resolves.toBeUndefined();
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("/api/posts/p%2F1");
    expect(init?.method).toBe("DELETE");
    expect(init?.credentials).toBe("include");
  });

  it("BLG-10: DELETE /api/posts/:id/images/:imageId returns the remaining images", async () => {
    const remaining = { message: "Image removed", images: [{ id: "i1", url: "/api/uploads/post/1.png" }] };
    fetchMock.mockResolvedValue(json(200, remaining));

    await expect(removePostImage("p1", "i 2")).resolves.toEqual(remaining);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("/api/posts/p1/images/i%202");
    expect(init?.method).toBe("DELETE");
  });

  it("BLG-10: the shared upload returns the attached image, whose id removing it needs", async () => {
    fetchMock.mockResolvedValue(json(201, { id: "i9", url: "/api/uploads/post/9.png", postId: "p1" }));
    const file = new File(["x"], "nile.png", { type: "image/png" });

    await expect(uploadPostImage("p1", file)).resolves.toEqual({ id: "i9", url: "/api/uploads/post/9.png", postId: "p1" });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("/api/posts/p1/images");
    expect([...(init?.body as FormData).keys()]).toEqual(["image"]);
  });

  it.each([
    [403, "You can only edit your own posts"],
    [404, "Post not found"],
  ])("rejects with the backend's ApiError (%p)", async (status, message) => {
    fetchMock.mockResolvedValue(json(status, { statusCode: status, message }));
    await expect(updatePost("p1", { title: "x" })).rejects.toMatchObject({ status, message });
  });
});

describe("postChanges: PATCH sends only what changed (omitted fields stay unchanged)", () => {
  const before = { values: { title: "T", content: "B", tags: ["egypt"] }, status: "draft" as const };

  it("sends nothing but the changed title", () => {
    expect(postChanges(before, { title: "T2", content: "B", tags: ["egypt"] }, "draft")).toEqual({ title: "T2" });
  });

  it("publishing a draft sends status 'published'", () => {
    expect(postChanges(before, before.values, "published")).toEqual({ status: "published" });
  });

  it("sends the whole tag list when a tag was added, removed or reordered", () => {
    expect(postChanges(before, { ...before.values, tags: ["egypt", "nile"] }, "draft")).toEqual({ tags: ["egypt", "nile"] });
    expect(postChanges(before, { ...before.values, tags: [] }, "draft")).toEqual({ tags: [] });
  });

  it("sends an empty object when nothing changed", () => {
    expect(postChanges(before, before.values, "draft")).toEqual({});
  });
});

describe("uploadErrorFor (GEN-08): the reason is chosen by status code", () => {
  it.each([
    [413, "The image is larger than 5 MB. Choose a smaller JPG or PNG."],
    [415, "Only JPG and PNG images can be uploaded."],
  ])("%p gets a clear message", (status, message) => {
    const error = uploadErrorFor(new ApiError(status, "Payload Too Large")) as ApiError;
    expect(error).toBeInstanceOf(ApiError);
    expect(error.status).toBe(status);
    expect(error.message).toBe(message);
  });

  it.each([400, 500])("%p keeps the backend's message", (status) => {
    const original = new ApiError(status, "A post can have at most 5 images");
    expect(uploadErrorFor(original)).toBe(original);
  });

  it("leaves a non-API error as it is", () => {
    const original = new TypeError("fetch failed");
    expect(uploadErrorFor(original)).toBe(original);
  });
});
