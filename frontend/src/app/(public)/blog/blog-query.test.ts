import { blogHref, formatPostDate, parseBlogParams, postsPath } from "./blog-query";

describe("/blog URL rules (BLG-02, BLG-08, BLG-09, GEN-05)", () => {
  it("defaults to page 1 with no tag and no search", () => {
    expect(parseBlogParams({})).toEqual({ filters: {}, page: 1, errors: {} });
  });

  it.each(["0", "-1", "abc", "2.5", ""])("GEN-05: an invalid page %p falls back to page 1", (page) => {
    expect(parseBlogParams({ page }).page).toBe(1);
  });

  it("BLG-09: trims the search and leaves out an empty one", () => {
    expect(parseBlogParams({ search: "  Luxor  " }).filters).toEqual({ search: "Luxor" });
    expect(parseBlogParams({ search: "   " }).filters).toEqual({});
  });

  it("BLG-09: accepts a 100-character search and refuses 101 characters with the backend's message", () => {
    const max = "a".repeat(100);
    expect(parseBlogParams({ search: max })).toEqual({ filters: { search: max }, page: 1, errors: {} });
    expect(parseBlogParams({ search: `${max}a` })).toEqual({
      filters: {},
      page: 1,
      errors: { search: ["Search must be at most 100 characters"] },
    });
  });

  it("BLG-08: lowercases and trims the tag, accepts 30 characters and refuses 31", () => {
    expect(parseBlogParams({ tag: "  Egypt " }).filters).toEqual({ tag: "egypt" });
    expect(parseBlogParams({ tag: "t".repeat(30) }).filters).toEqual({ tag: "t".repeat(30) });
    expect(parseBlogParams({ tag: "t".repeat(31) })).toEqual({
      filters: {},
      page: 1,
      errors: { tag: ["Tag must be at most 30 characters"] },
    });
  });

  it("uses the first value of a repeated parameter", () => {
    expect(parseBlogParams({ search: ["nile", "cairo"], tag: ["egypt", "x"], page: ["2", "5"] })).toEqual({
      filters: { search: "nile", tag: "egypt" },
      page: 2,
      errors: {},
    });
  });

  it("builds /blog links without page 1, keeping search and tag", () => {
    expect(blogHref({})).toBe("/blog");
    expect(blogHref({ search: "nile cruise", tag: "egypt" })).toBe("/blog?search=nile+cruise&tag=egypt");
    expect(blogHref({ tag: "egypt" }, 3)).toBe("/blog?tag=egypt&page=3");
  });

  it("builds the GET /api/posts path with only valid parameters", () => {
    expect(postsPath({}, 1)).toBe("/posts?page=1");
    expect(postsPath({ search: "Luxor & Aswan", tag: "egypt" }, 2)).toBe("/posts?search=Luxor+%26+Aswan&tag=egypt&page=2");
  });

  it("shows the post date as day, month and year (UTC)", () => {
    expect(formatPostDate("2026-11-09T12:00:00.000Z")).toBe("9 Nov 2026");
    expect(formatPostDate("2026-11-09T23:30:00.000Z")).toBe("9 Nov 2026");
    expect(formatPostDate("not a date")).toBe("");
  });
});
