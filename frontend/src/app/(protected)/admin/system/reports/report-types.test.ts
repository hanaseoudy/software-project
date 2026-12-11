import { contentLink, formatReportedOn, reportsApiPath, reportsHref, type ReportItem } from "./report-types";

const base: ReportItem = {
  id: "r1",
  contentType: "post",
  contentId: "p1",
  reason: "Spam",
  status: "open",
  createdAt: "2026-12-05T12:22:00.000Z",
  reporter: { id: "u1", name: "Sara Ali" },
  contentPreview: "Best street food in Cairo",
  parentId: null,
};

describe("GEN-10: link to the reported content", () => {
  it("links a post and an itinerary to their own pages", () => {
    expect(contentLink(base)).toEqual({ href: "/blog/p1", label: "Open the post" });
    expect(contentLink({ ...base, contentType: "itinerary", contentId: "i1" })).toEqual({
      href: "/explore/i1",
      label: "Open the itinerary",
    });
  });

  it("links a comment to its post and a review to its hotel (parentId)", () => {
    expect(contentLink({ ...base, contentType: "comment", contentId: "c1", parentId: "p9" })).toEqual({
      href: "/blog/p9",
      label: "Open the post",
    });
    expect(contentLink({ ...base, contentType: "review", contentId: "v1", parentId: "h7" })).toEqual({
      href: "/hotels/h7",
      label: "Open the hotel",
    });
  });

  it("has no link when the content was deleted or the parent is unknown", () => {
    expect(contentLink({ ...base, contentPreview: null })).toBeNull();
    expect(contentLink({ ...base, contentType: "comment", contentId: "c1", parentId: null })).toBeNull();
  });
});

describe("GEN-05: page links and API path", () => {
  it("keeps page 1 without a query and asks the backend for the page", () => {
    expect(reportsHref(1)).toBe("/admin/system/reports");
    expect(reportsHref(3)).toBe("/admin/system/reports?page=3");
    expect(reportsApiPath(2)).toBe("/admin/reports?page=2");
  });
});

it("shows the report time in UTC", () => {
  expect(formatReportedOn("2026-12-05T12:22:00.000Z")).toBe("5 Dec 2026, 12:22 UTC");
});
