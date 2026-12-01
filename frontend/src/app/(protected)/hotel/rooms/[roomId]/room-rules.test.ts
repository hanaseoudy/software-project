import {
  detailsPatch,
  validateBlock,
  validateBookableRange,
  validateDates,
  validateDetails,
  type HotelRoom,
} from "./room-rules";

const ROOM: HotelRoom = {
  id: "room-9",
  hotelId: "hotel-1",
  roomNumber: "A101",
  type: "Double",
  beds: 2,
  maxOccupancy: 3,
  pricePerNight: 120.5,
  currency: "USD",
  isActive: true,
  availabilityRanges: [{ id: "r1", startDate: "2026-12-10", endDate: "2026-12-20" }],
  blocks: [],
};

describe("validateDetails (HTL-05)", () => {
  it("accepts the limits and refuses one past them", () => {
    expect(validateDetails({ beds: "1", maxOccupancy: "1", pricePerNight: "0.01" })).toEqual({});
    expect(validateDetails({ beds: "50", maxOccupancy: "100", pricePerNight: "99999.99" })).toEqual({});
    expect(validateDetails({ beds: "0", maxOccupancy: "101", pricePerNight: "0" })).toEqual({
      beds: ["Beds must be at least 1."],
      maxOccupancy: ["Maximum guests can be at most 100."],
      pricePerNight: ["The price per night must be more than 0."],
    });
    expect(validateDetails({ beds: "51", maxOccupancy: "2.5", pricePerNight: "1.005" })).toEqual({
      beds: ["Beds can be at most 50."],
      maxOccupancy: ["Maximum guests must be a whole number."],
      pricePerNight: ["Enter a price such as 120 or 120.50 (at most 2 decimals)."],
    });
  });

  it("sends only the fields that changed", () => {
    expect(detailsPatch(ROOM, { beds: "2", maxOccupancy: "3", pricePerNight: "120.50" })).toEqual({});
    expect(detailsPatch(ROOM, { beds: "3", maxOccupancy: "3", pricePerNight: "99" })).toEqual({ beds: 3, pricePerNight: 99 });
  });
});

describe("date ranges (HTL-04, HTL-06)", () => {
  it("needs real days and an end on or after the start", () => {
    expect(validateDates("", "2026-02-30")).toEqual({
      startDate: ["Choose the first day."],
      endDate: ["Choose the last day."],
    });
    expect(validateDates("2026-12-05", "2026-12-04")).toEqual({
      endDate: ["The last day must be on or after the first day."],
    });
    expect(validateDates("2026-12-05", "2026-12-05")).toEqual({});
  });

  it("refuses a bookable range that overlaps another, counting both days", () => {
    expect(validateBookableRange("2026-12-20", "2026-12-22", ROOM.availabilityRanges).startDate).toEqual([
      "These dates overlap the range 2026-12-10 to 2026-12-20.",
    ]);
    expect(validateBookableRange("2026-12-21", "2026-12-22", ROOM.availabilityRanges)).toEqual({});
  });

  it("ignores the range being edited", () => {
    expect(validateBookableRange("2026-12-08", "2026-12-25", ROOM.availabilityRanges, "r1")).toEqual({});
  });

  it("allows an optional block reason of at most 200 characters", () => {
    expect(validateBlock("2026-12-01", "2026-12-02", "")).toEqual({});
    expect(validateBlock("2026-12-01", "2026-12-02", "x".repeat(200))).toEqual({});
    expect(validateBlock("2026-12-01", "2026-12-02", "x".repeat(201))).toEqual({ reason: ["Use at most 200 characters."] });
  });
});
