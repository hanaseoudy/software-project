/**
 * @jest-environment node
 */
import { ApiError } from "@/lib/api";

import { AUTHOR_REVALIDATE_SECONDS, authorPath, countryNames, exploreHref, getAuthorPage } from "./author-api";

// The static page must not read cookies: if anything called next/headers, these would record it.
const cookies = jest.fn();
const headers = jest.fn();
jest.mock("next/headers", () => ({ cookies: () => cookies(), headers: () => headers() }));

const ORIGINAL_ENV = process.env;
let fetchMock: jest.Mock;

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
}

beforeEach(() => {
  process.env = { ...ORIGINAL_ENV, BACKEND_URL: "http://backend.test:3000/" };
  fetchMock = jest.fn();
  global.fetch = fetchMock as typeof fetch;
  cookies.mockReset();
  headers.mockReset();
});

afterAll(() => {
  process.env = ORIGINAL_ENV;
});

describe("GET /api/authors/:id for the static author page (BLG-12, PDF §9 ISR)", () => {
  it("calls the backend once with no cookie, cached for 60 seconds, and returns the page", async () => {
    const page = { authorId: "a1", name: "Mona Adel" };
    fetchMock.mockResolvedValue(json(200, page));

    await expect(getAuthorPage("a1")).resolves.toEqual(page);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("http://backend.test:3000/api/authors/a1");
    expect(init).toEqual({ headers: { Accept: "application/json" }, next: { revalidate: 60 } });
    expect(JSON.stringify(init)).not.toMatch(/cookie|credentials/i);
    expect(AUTHOR_REVALIDATE_SECONDS).toBe(60);
    expect(cookies).not.toHaveBeenCalled();
    expect(headers).not.toHaveBeenCalled();
  });

  it.each([
    ["a b", "/api/authors/a%20b"],
    ["a/b", "/api/authors/a%2Fb"],
    ["50%", "/api/authors/50%25"],
    ["?page=2", "/api/authors/%3Fpage%3D2"],
  ])("encodes the id %p exactly once (%p)", async (id, path) => {
    fetchMock.mockResolvedValue(json(200, {}));
    await getAuthorPage(id);
    expect(fetchMock.mock.calls[0][0]).toBe(`http://backend.test:3000${path}`);
  });

  it.each([
    [404, { statusCode: 404, message: "Author not found", error: "Not Found" }],
    [400, { message: "Validation failed", errors: { id: ["Author id must be a valid id"] } }],
    [500, { statusCode: 500, message: "Could not load the author page" }],
  ])("throws an ApiError with the status %p", async (status, body) => {
    fetchMock.mockResolvedValue(json(status, body));
    const error = await getAuthorPage("a1").catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(ApiError);
    expect((error as ApiError).status).toBe(status);
  });

  it("asks for later pages of posts with ?page= only above page 1", () => {
    expect(authorPath("a1")).toBe("/authors/a1");
    expect(authorPath("a1", 1)).toBe("/authors/a1");
    expect(authorPath("a1", 3)).toBe("/authors/a1?page=3");
    expect(authorPath("a b", 2)).toBe("/authors/a%20b?page=2");
  });

  it("links an itinerary to its public page, with the id encoded once", () => {
    expect(exploreHref("i1")).toBe("/explore/i1");
    expect(exploreHref("i 1/x")).toBe("/explore/i%201%2Fx");
  });
});

describe("countryNames: an itinerary's country codes shown by name (ITN-20 review fix)", () => {
  it.each([
    ["US", "United States"],
    ["FR", "France"],
    ["EG", "Egypt"],
    ["AE", "United Arab Emirates"],
    ["fr", "France"],
    [" eg ", "Egypt"],
  ])("%p is shown as %p", (code, name) => {
    expect(countryNames([code])).toEqual([name]);
  });

  it("keeps the endpoint's order and does not sort or remove repeats", () => {
    expect(countryNames(["JO", "EG", "AE", "EG"])).toEqual(["Jordan", "Egypt", "United Arab Emirates", "Egypt"]);
  });

  it.each([
    ["an unknown code", "XX", "XX"],
    ["an unknown lowercase code", "xx", "xx"],
    ["a three-letter code", "EGY", "EGY"],
    ["a code with a digit", "E1", "E1"],
    ["a code with spaces around it", "  Q1  ", "Q1"],
  ])("%s falls back to the code text, never a crash or an empty name", (_case, code, shown) => {
    expect(countryNames([code])).toEqual([shown]);
  });

  it("leaves out blank codes, so an empty or blank list gives no names", () => {
    expect(countryNames([])).toEqual([]);
    expect(countryNames(["", "  "])).toEqual([]);
    expect(countryNames(["EG", "", "FR"])).toEqual(["Egypt", "France"]);
    expect(countryNames([null as unknown as string, "EG"])).toEqual(["Egypt"]);
  });

  it("makes no request for country data (the names are built in, so the page stays static)", () => {
    expect(countryNames(["EG", "FR"])).toEqual(["Egypt", "France"]);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
