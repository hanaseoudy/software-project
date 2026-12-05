import { formatStayDay, parseStatusParam, reservationsHref, reservationsPath } from "./reservation-types";

describe("parseStatusParam (HTL-22)", () => {
  it("accepts only the three statuses the backend filters by", () => {
    expect(parseStatusParam("CONFIRMED")).toBe("CONFIRMED");
    expect(parseStatusParam("COMPLETED")).toBe("COMPLETED");
    expect(parseStatusParam("CANCELLED")).toBe("CANCELLED");
    expect(parseStatusParam("PENDING_PAYMENT")).toBeNull();
    expect(parseStatusParam("confirmed")).toBeNull();
    expect(parseStatusParam(undefined)).toBeNull();
  });

  it("uses the first value when the parameter is repeated", () => {
    expect(parseStatusParam(["CANCELLED", "CONFIRMED"])).toBe("CANCELLED");
  });
});

describe("reservation URLs", () => {
  it("leaves page 1 and 'all' out of the page URL", () => {
    expect(reservationsHref(null, 1)).toBe("/hotel/reservations");
    expect(reservationsHref("CONFIRMED", 1)).toBe("/hotel/reservations?status=CONFIRMED");
    expect(reservationsHref("CANCELLED", 3)).toBe("/hotel/reservations?status=CANCELLED&page=3");
    expect(reservationsHref(null, 2)).toBe("/hotel/reservations?page=2");
  });

  it("builds the backend path with page and status (no limit parameter, GEN-05)", () => {
    expect(reservationsPath("h 1", null, 2)).toBe("/hotels/h%201/reservations?page=2");
    expect(reservationsPath("hotel-1", "COMPLETED", 1)).toBe("/hotels/hotel-1/reservations?page=1&status=COMPLETED");
  });
});

describe("formatStayDay", () => {
  it("shows the calendar day without a time zone shift", () => {
    expect(formatStayDay("2026-12-20")).toBe("20 Dec 2026");
    expect(formatStayDay("2027-01-01")).toBe("1 Jan 2027");
  });

  it("returns the text unchanged when it is not a date", () => {
    expect(formatStayDay("soon")).toBe("soon");
  });
});
