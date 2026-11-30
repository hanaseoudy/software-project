import { BOOKING_STATUSES, toBookingStatus } from "./booking-status";

describe("GEN-11 booking statuses", () => {
  it("has exactly the five statuses from the requirement", () => {
    expect(BOOKING_STATUSES).toEqual([
      "Pending Payment",
      "Confirmed",
      "Completed",
      "Expired",
      "Cancelled",
    ]);
  });
  it("recognises each backend spelling", () => {
    expect(toBookingStatus("Pending Payment")).toBe("Pending Payment");
    expect(toBookingStatus("PENDING_PAYMENT")).toBe("Pending Payment");
    expect(toBookingStatus("cancelled")).toBe("Cancelled");
  });
  it("returns null for anything else", () => {
    expect(toBookingStatus("Refunded")).toBeNull();
    expect(toBookingStatus("")).toBeNull();
  });
});
