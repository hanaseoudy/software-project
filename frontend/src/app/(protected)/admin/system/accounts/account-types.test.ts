import { accountsApiPath, accountsHref, formatRegistered, parseFilters, roleLabel, statusLabel } from "./account-types";

describe("ACC-14: account filters in the URL", () => {
  it("reads search, role and status, and drops unknown values", () => {
    expect(parseFilters({ search: "  nour ", role: "moderator", status: "suspended" })).toEqual({
      search: "nour",
      role: "moderator",
      status: "suspended",
    });
    expect(parseFilters({ role: "superuser", status: "banned" })).toEqual({ search: "", role: "", status: "" });
    expect(parseFilters({ role: ["user", "admin"] })).toEqual({ search: "", role: "user", status: "" });
  });

  it("builds the page URL without empty filters or page 1", () => {
    expect(accountsHref({ search: "", role: "", status: "" }, 1)).toBe("/admin/system/accounts");
    expect(accountsHref({ search: "nour h", role: "user", status: "active" }, 3)).toBe(
      "/admin/system/accounts?search=nour+h&role=user&status=active&page=3",
    );
  });

  it("always sends page to the backend", () => {
    expect(accountsApiPath({ search: "", role: "", status: "" }, 1)).toBe("/admin/accounts?page=1");
    expect(accountsApiPath({ search: "a@b.com", role: "", status: "deactivated" }, 2)).toBe(
      "/admin/accounts?search=a%40b.com&status=deactivated&page=2",
    );
  });
});

describe("account labels", () => {
  it("names roles and statuses, and keeps unknown values as they are", () => {
    expect(roleLabel("moderator")).toBe("Moderator");
    expect(statusLabel("deactivated")).toBe("Deactivated");
    expect(roleLabel("robot")).toBe("robot");
  });

  it("formats the registration date as a UTC day", () => {
    expect(formatRegistered("2026-11-10T23:30:00.000Z")).toBe("10 Nov 2026");
    expect(formatRegistered("not a date")).toBe("not a date");
  });
});
