/**
 * @jest-environment node
 */
// Node environment: real fetch API classes for the real apiFetch, with a minimal `window` stub, as in
// post-api.test.ts. Only fetch is mocked; no request reaches a backend.

import { ApiError, NETWORK_ERROR_STATUS } from "@/lib/api";

import { attachErrorMessage, attachItinerary, listMyItineraries } from "./itinerary-api";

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

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

const PAGE = {
  items: [{ id: "it1", title: "Nile week", countryIds: ["EG"], startDate: "2027-02-10", visibility: "PRIVATE", dayCount: 7 }],
  total: 11,
  page: 1,
  pageSize: 10,
  totalPages: 2,
};

describe("ITN-03: GET /api/itineraries (the logged-in user's own itineraries)", () => {
  it("asks for page 1 with the login cookie and returns the page as the endpoint sends it", async () => {
    fetchMock.mockResolvedValue(json(200, PAGE));

    await expect(listMyItineraries()).resolves.toEqual(PAGE);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("/api/itineraries?page=1");
    expect(init?.method ?? "GET").toBe("GET");
    expect(init?.credentials).toBe("include");
  });

  it("asks for a later page with ?page=N only (fixed page size 10, no limit parameter)", async () => {
    fetchMock.mockResolvedValue(json(200, { ...PAGE, page: 3 }));
    await listMyItineraries(3);
    expect(fetchMock.mock.calls[0][0]).toBe("/api/itineraries?page=3");
  });
});

describe("BLG-13: PATCH /api/posts/:id/itinerary", () => {
  it("sends exactly { itineraryId } as JSON with the login cookie, the post id encoded once", async () => {
    fetchMock.mockResolvedValue(json(200, { postId: "p 1", itineraryId: "it1" }));

    await expect(attachItinerary("p 1", "it1")).resolves.toEqual({ postId: "p 1", itineraryId: "it1" });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("/api/posts/p%201/itinerary");
    expect(init?.method).toBe("PATCH");
    expect(init?.credentials).toBe("include");
    expect(new Headers(init?.headers).get("Content-Type")).toBe("application/json");
    expect(JSON.parse(String(init?.body))).toEqual({ itineraryId: "it1" });
  });

  it.each([
    [400, { message: "Validation failed", errors: { itineraryId: ["Itinerary id must be a valid id, or null to remove the itinerary"] } }],
    [403, { statusCode: 403, message: "You can only attach your own itineraries" }],
    [404, { statusCode: 404, message: "Itinerary not found" }],
  ])("rejects with the backend's ApiError (%p)", async (status, body) => {
    fetchMock.mockResolvedValue(json(status, body));
    const error = await attachItinerary("p1", "it1").catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(ApiError);
    expect((error as ApiError).status).toBe(status);
  });

  it("keeps the 400 field errors for the itinerary field (GEN-02)", async () => {
    fetchMock.mockResolvedValue(json(400, { message: "Validation failed", errors: { itineraryId: ["Bad id"] } }));
    const error = (await attachItinerary("p1", "x").catch((caught: unknown) => caught)) as ApiError;
    expect(error.fieldErrors).toEqual({ itineraryId: ["Bad id"] });
  });
});

describe("attachErrorMessage: a friendly reason chosen by status code", () => {
  it.each([
    [400, "This itinerary can't be attached. Check the itinerary field, then try again."],
    [401, "Your session has expired. Log in again, then attach the itinerary."],
    [403, "You can only attach your own itineraries to your own posts. Choose another itinerary."],
    [404, "This itinerary or post no longer exists. Choose another itinerary."],
    [500, "We couldn't attach the itinerary. Please try again."],
    [503, "We couldn't attach the itinerary. Please try again."],
  ])("%p", (status, message) => {
    expect(attachErrorMessage(new ApiError(status, "Some backend text"))).toBe(message);
  });

  it("does not depend on the backend's message text", () => {
    expect(attachErrorMessage(new ApiError(403, "Post not found"))).toBe(attachErrorMessage(new ApiError(403, "Anything")));
  });

  it("a network error keeps the client's friendly message; anything else gets a generic one", () => {
    expect(attachErrorMessage(new ApiError(NETWORK_ERROR_STATUS, "We couldn't reach the server."))).toBe(
      "We couldn't reach the server.",
    );
    expect(attachErrorMessage(new TypeError("boom"))).toBe("We couldn't attach the itinerary. Please try again.");
  });
});
