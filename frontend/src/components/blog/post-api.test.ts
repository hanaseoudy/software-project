/**
 * @jest-environment node
 */
// Node environment: real fetch API classes (Response, FormData, File) for the real apiFetch.
// A minimal `window` stub stands in for the browser, as in lib/api/client.test.ts.

import { createPost, uploadPostImage } from "./post-api";

const fetchMock = jest.fn<Promise<Response>, [RequestInfo | URL, RequestInit?]>();

beforeEach(() => {
  fetchMock.mockReset();
  global.fetch = fetchMock as unknown as typeof fetch;
  (globalThis as unknown as { window: unknown }).window = {
    location: { pathname: "/blog/new", search: "", assign: jest.fn() },
  };
});

afterAll(() => {
  delete (globalThis as { window?: unknown }).window;
});

const created = (body: unknown) =>
  new Response(JSON.stringify(body), { status: 201, headers: { "Content-Type": "application/json" } });

describe("post editor calls (BLG-01, BLG-10, GEN-08)", () => {
  it("BLG-01: POST /api/posts sends title, content, status and tags as JSON with the login cookie", async () => {
    fetchMock.mockResolvedValue(created({ id: "p1", status: "draft", images: [] }));

    await expect(createPost({ title: "Luxor", content: "Karnak", tags: ["egypt"] }, "draft")).resolves.toEqual({
      id: "p1",
      status: "draft",
      images: [],
    });

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("/api/posts");
    expect(init?.method).toBe("POST");
    expect(init?.credentials).toBe("include");
    expect(new Headers(init?.headers).get("Content-Type")).toBe("application/json");
    expect(JSON.parse(String(init?.body))).toEqual({ title: "Luxor", content: "Karnak", status: "draft", tags: ["egypt"] });
  });

  it("BLG-10: POST /api/posts/:id/images sends one file in the multipart field \"image\"", async () => {
    fetchMock.mockResolvedValue(created({ id: "i1", url: "/api/uploads/post/1.png", postId: "p 1" }));
    const file = new File(["x"], "nile.png", { type: "image/png" });

    await uploadPostImage("p 1", file);

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("/api/posts/p%201/images");
    expect(init?.method).toBe("POST");
    expect(init?.credentials).toBe("include");
    const body = init?.body as FormData;
    expect([...body.keys()]).toEqual(["image"]);
    expect((body.get("image") as File).name).toBe("nile.png");
  });

  it("rejects with the backend's ApiError so the form can show it", async () => {
    fetchMock.mockResolvedValue(
      new Response(JSON.stringify({ message: "Validation failed", errors: { title: ["Title is required"] } }), {
        status: 400,
        headers: { "Content-Type": "application/json" },
      }),
    );
    await expect(createPost({ title: "", content: "x", tags: [] }, "published")).rejects.toMatchObject({
      status: 400,
      fieldErrors: { title: ["Title is required"] },
    });
  });
});
