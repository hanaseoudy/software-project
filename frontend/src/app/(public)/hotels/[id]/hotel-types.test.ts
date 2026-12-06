import {
  availableRoomsPath,
  bookHref,
  describeTiers,
  detailsHref,
  formatReviewDate,
  loginToBookHref,
  roomsFromParams,
  stayFromParams,
  validateStay,
} from "./hotel-types";

const STAY = { checkIn: "2026-12-20", checkOut: "2026-12-23" };

describe("stay dates (HTL-15)", () => {
  it("reads the dates and the chosen rooms from the URL", () => {
    expect(stayFromParams({ checkIn: " 2026-12-20 ", checkOut: ["2026-12-23", "x"] })).toEqual(STAY);
    expect(stayFromParams({})).toEqual({ checkIn: "", checkOut: "" });
    expect(roomsFromParams({ rooms: "a, b,,a" })).toEqual(["a", "b"]);
    expect(roomsFromParams({})).toEqual([]);
  });

  it("needs real dates, check-in today or later, and check-out after check-in", () => {
    expect(validateStay(STAY, "2026-12-01")).toEqual({});
    expect(validateStay(STAY, "2026-12-20")).toEqual({});
    expect(validateStay({ checkIn: "", checkOut: "" })).toEqual({
      checkIn: ["Choose a check-in date."],
      checkOut: ["Choose a check-out date."],
    });
    expect(validateStay(STAY, "2026-12-21").checkIn).toEqual(["Check-in cannot be in the past."]);
    expect(validateStay({ checkIn: "2026-12-20", checkOut: "2026-12-20" }, "2026-12-01").checkOut).toEqual([
      "Check-out must be after check-in.",
    ]);
    expect(validateStay({ checkIn: "2026-13-45", checkOut: "2026-12-23" }, "2026-12-01").checkIn).toEqual([
      "Choose a check-in date.",
    ]);
  });
});

describe("URLs", () => {
  it("builds this page's URL and leaves page 1 and empty values out", () => {
    expect(detailsHref("h1", {})).toBe("/hotels/h1");
    expect(detailsHref("h1", { stay: STAY })).toBe("/hotels/h1?checkIn=2026-12-20&checkOut=2026-12-23");
    expect(detailsHref("h1", { stay: STAY, selected: ["a", "b"], roomsPage: 2, reviewsPage: 3 })).toBe(
      "/hotels/h1?checkIn=2026-12-20&checkOut=2026-12-23&rooms=a%2Cb&roomsPage=2&reviewsPage=3",
    );
    expect(detailsHref("h1", { stay: { checkIn: "2026-12-20", checkOut: "" }, roomsPage: 1 })).toBe("/hotels/h1");
  });

  it("asks the backend for rooms and reviews by page, never with a limit (GEN-05)", () => {
    expect(availableRoomsPath("h1", STAY, 2)).toBe(
      "/hotels/h1/rooms/available?checkIn=2026-12-20&checkOut=2026-12-23&page=2",
    );
    expect(availableRoomsPath("h 1", STAY, 1)).toContain("/hotels/h%201/rooms/available");
  });

  it("links to the booking page with the stay and rooms, and to login first for a guest (ACC-10)", () => {
    expect(bookHref("h1", STAY, ["a", "b"])).toBe("/hotels/h1/book?checkIn=2026-12-20&checkOut=2026-12-23&rooms=a%2Cb");
    const login = loginToBookHref("h1", STAY, ["a"]);
    expect(login.startsWith("/login?returnTo=")).toBe(true);
    expect(new URLSearchParams(login.split("?")[1]).get("returnTo")).toBe(bookHref("h1", STAY, ["a"]));
  });
});

describe("display helpers", () => {
  it("formats a review date without a time zone shift", () => {
    expect(formatReviewDate("2026-11-18T23:30:00.000Z")).toBe("18 Nov 2026");
    expect(formatReviewDate("nope")).toBe("");
  });

  it("describes the cancellation tiers from the longest notice to the shortest (HTL-10)", () => {
    expect(
      describeTiers([
        { daysBeforeCheckIn: 0, refundPercentage: 0 },
        { daysBeforeCheckIn: 7, refundPercentage: 100 },
        { daysBeforeCheckIn: 1, refundPercentage: 50 },
      ]),
    ).toEqual([
      "7 or more days before check-in: 100% refund",
      "1 or more days before check-in: 50% refund",
      "On the day of check-in or later: 0% refund",
    ]);
    expect(describeTiers([])).toEqual([]);
  });
});
