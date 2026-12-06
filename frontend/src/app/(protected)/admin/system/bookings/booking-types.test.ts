import {
  bookingsApiPath,
  bookingsHref,
  formatDay,
  formatTravelDates,
  parseFilters,
  validateFilters,
} from "./booking-types";

const NONE = { type: "", status: "", from: "", to: "" } as const;

describe("ACC-17: booking filters in the URL", () => {
  it("reads type, status and dates, and drops unknown or malformed values", () => {
    expect(parseFilters({ type: "hotel", status: "CONFIRMED", from: "2026-11-01", to: "2026-11-30" })).toEqual({
      type: "hotel",
      status: "CONFIRMED",
      from: "2026-11-01",
      to: "2026-11-30",
    });
    expect(parseFilters({ type: "bus", status: "confirmed", from: "yesterday", to: "2026-13" })).toEqual(NONE);
  });

  it("builds the page URL without empty filters or page 1", () => {
    expect(bookingsHref(NONE, 1)).toBe("/admin/system/bookings");
    expect(bookingsHref({ type: "flight", status: "CANCELLED", from: "2026-11-01", to: "" }, 2)).toBe(
      "/admin/system/bookings?type=flight&status=CANCELLED&from=2026-11-01&page=2",
    );
  });

  it("always sends page to the backend", () => {
    expect(bookingsApiPath(NONE, 1)).toBe("/admin/bookings?page=1");
    expect(bookingsApiPath({ ...NONE, to: "2026-11-30" }, 3)).toBe("/admin/bookings?to=2026-11-30&page=3");
  });

  it("refuses an end date before the start date; the same day is allowed", () => {
    expect(validateFilters({ ...NONE, from: "2026-11-10", to: "2026-11-09" })).toEqual({
      to: ["The end date cannot be before the start date."],
    });
    expect(validateFilters({ ...NONE, from: "2026-11-10", to: "2026-11-10" })).toEqual({});
  });
});

describe("booking dates", () => {
  it("shows UTC days", () => {
    expect(formatDay("2026-12-05T23:30:00.000Z")).toBe("5 Dec 2026");
    expect(formatDay(null)).toBe("—");
  });

  it("shows a range, or one day when the trip starts and ends the same day", () => {
    expect(formatTravelDates("2026-12-20T00:00:00.000Z", "2026-12-23T00:00:00.000Z")).toBe("20 Dec 2026 – 23 Dec 2026");
    expect(formatTravelDates("2026-12-05T10:00:00.000Z", "2026-12-05T13:00:00.000Z")).toBe("5 Dec 2026");
    expect(formatTravelDates(null, null)).toBe("—");
  });
});
