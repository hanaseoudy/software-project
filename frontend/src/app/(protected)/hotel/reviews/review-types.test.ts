import { formatReviewDate, validateReply } from "./review-types";

describe("validateReply (HTL-26: 1 to 1000 characters, trimmed)", () => {
  it("needs some text", () => {
    expect(validateReply("")).toBe("Write a reply first.");
    expect(validateReply("   ")).toBe("Write a reply first.");
    expect(validateReply("x")).toBeNull();
  });

  it("allows 1000 characters after trimming, not 1001", () => {
    expect(validateReply(` ${"x".repeat(1000)} `)).toBeNull();
    expect(validateReply("x".repeat(1001))).toBe("Use at most 1000 characters.");
  });
});

describe("formatReviewDate", () => {
  it("shows the UTC day", () => {
    expect(formatReviewDate("2026-11-18T23:30:00.000Z")).toBe("18 Nov 2026");
    expect(formatReviewDate("not a date")).toBe("");
  });
});
