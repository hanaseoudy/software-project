/**
 * @jest-environment node
 */
// BLG-03 / PDF §9: the list is loaded on the server, per request, with the user's own login
// cookie. The real serverFetch runs here; only Next's cookie store and the network are faked.
import { MyPostsList } from "./my-posts-list";

const cookieStore = new Map<string, string>();
jest.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (cookieStore.has(name) ? { name, value: cookieStore.get(name) } : undefined),
  }),
}));

const ORIGINAL_ENV = process.env;
let fetchMock: jest.Mock;

beforeEach(() => {
  process.env = { ...ORIGINAL_ENV, BACKEND_URL: "http://backend.test:3000" };
  cookieStore.clear();
  fetchMock = jest.fn(
    async () =>
      new Response(JSON.stringify({ items: [], total: 0, page: 2, pageSize: 10, totalPages: 0 }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
  );
  global.fetch = fetchMock as typeof fetch;
});

afterAll(() => {
  process.env = ORIGINAL_ENV;
});

describe("/blog/mine request (BLG-03)", () => {
  it("sends GET /api/posts/mine with the page, the login cookie and no caching", async () => {
    cookieStore.set("access_token", "test-token");
    cookieStore.set("unrelated", "not-forwarded");

    await MyPostsList({ page: 2 });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("http://backend.test:3000/api/posts/mine?page=2");
    expect(init.method ?? "GET").toBe("GET");
    expect(new Headers(init.headers).get("Cookie")).toBe("access_token=test-token");
    expect(init.cache).toBe("no-store");
  });
});
