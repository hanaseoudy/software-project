import {
  actionLabel,
  auditLogsApiPath,
  auditLogsHref,
  detailLines,
  formatWhen,
  parseFilters,
  targetLabel,
  validateFilters,
} from "./audit-types";

const NONE = { action: "", targetType: "", from: "", to: "" } as const;

describe("GEN-07: audit log filters in the URL", () => {
  it("reads action, target and dates, and drops unknown or malformed values", () => {
    expect(parseFilters({ action: "ACCOUNT_SUSPENDED", targetType: "account", from: "2026-11-01", to: "2026-11-30" })).toEqual({
      action: "ACCOUNT_SUSPENDED",
      targetType: "account",
      from: "2026-11-01",
      to: "2026-11-30",
    });
    expect(parseFilters({ action: "drop_table", targetType: "Account", from: "today", to: "2026-1-1" })).toEqual(NONE);
  });

  it("builds the page URL without empty filters or page 1", () => {
    expect(auditLogsHref(NONE, 1)).toBe("/admin/system/audit-logs");
    expect(auditLogsHref({ ...NONE, action: "PASSWORD_RESET", to: "2026-11-30" }, 2)).toBe(
      "/admin/system/audit-logs?action=PASSWORD_RESET&to=2026-11-30&page=2",
    );
  });

  it("sends 'to' as the end of that day, so both days are included", () => {
    expect(auditLogsApiPath(NONE, 1)).toBe("/admin/audit-logs?page=1");
    expect(auditLogsApiPath({ action: "", targetType: "hotel", from: "2026-11-01", to: "2026-11-30" }, 3)).toBe(
      "/admin/audit-logs?targetType=hotel&from=2026-11-01&to=2026-11-30T23%3A59%3A59.999Z&page=3",
    );
  });

  it("refuses an end date before the start date; the same day is allowed", () => {
    expect(validateFilters({ ...NONE, from: "2026-11-10", to: "2026-11-09" })).toEqual({
      to: ["The end date cannot be before the start date."],
    });
    expect(validateFilters({ ...NONE, from: "2026-11-10", to: "2026-11-10" })).toEqual({});
  });
});

describe("GEN-07: readable entries", () => {
  it("names known and unknown actions and targets", () => {
    expect(actionLabel("PROVIDER_DEACTIVATED")).toBe("Provider deactivated");
    expect(actionLabel("BLOG_POST_FEATURED")).toBe("Blog post featured");
    expect(targetLabel("airline")).toBe("Airline");
    expect(targetLabel("blog")).toBe("Blog");
  });

  it("turns the details object into short lines and skips empty values", () => {
    expect(detailLines({ providerType: "hotel", providerId: "h1", note: null, reportsResolved: 2, extra: { a: 1 } })).toEqual([
      "Provider type: hotel",
      "Provider id: h1",
      "Reports resolved: 2",
      'Extra: {"a":1}',
    ]);
    expect(detailLines(null)).toEqual([]);
  });

  it("shows when in UTC", () => {
    expect(formatWhen("2026-11-17T10:05:00.000Z")).toBe("17 Nov 2026, 10:05 UTC");
  });
});
