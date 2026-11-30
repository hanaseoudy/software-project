import {
  initialSelection,
  nightsBetween,
  toHoldBody,
  totalPrice,
  validateSelection,
  validateStay,
  type AvailableRoom,
} from "./booking-rules";

const room = (id: string, roomNumber: string, pricePerNight: number, maxOccupancy: number): AvailableRoom => ({
  id,
  roomNumber,
  type: "Double",
  beds: 2,
  maxOccupancy,
  pricePerNight,
  currency: "USD",
  nights: 3,
  totalStayPrice: pricePerNight * 3,
});

const A = room("a", "101", 100, 2);
const B = room("b", "102", 120.5, 3);
const ROOMS = [A, B];

describe("nightsBetween", () => {
  it("counts the nights of a stay and returns 0 for an invalid stay", () => {
    expect(nightsBetween("2030-12-20", "2030-12-23")).toBe(3);
    expect(nightsBetween("2030-12-31", "2031-01-01")).toBe(1);
    expect(nightsBetween("2030-12-20", "2030-12-20")).toBe(0);
    expect(nightsBetween("2030-02-30", "2030-03-02")).toBe(0);
  });
});

describe("validateStay (HTL-18 dates)", () => {
  const today = "2030-06-15";
  it("needs real dates", () => {
    expect(validateStay(undefined, "nope", today)).toEqual({
      checkIn: ["Choose a check-in date."],
      checkOut: ["Choose a check-out date."],
    });
  });
  it("refuses a check-in in the past but allows today", () => {
    expect(validateStay("2030-06-14", "2030-06-16", today).checkIn).toEqual(["Check-in cannot be in the past."]);
    expect(validateStay("2030-06-15", "2030-06-16", today)).toEqual({});
  });
  it("needs check-out after check-in", () => {
    expect(validateStay("2030-06-20", "2030-06-20", today).checkOut).toEqual(["Check-out must be after check-in."]);
  });
});

describe("totalPrice (HTL-16)", () => {
  it("is the sum over the chosen rooms of nights x price", () => {
    const selection = { a: { adults: 1, children: 0 }, b: { adults: 1, children: 1 } };
    expect(totalPrice(ROOMS, selection, 3)).toBe(3 * 100 + 3 * 120.5);
    expect(totalPrice(ROOMS, { b: { adults: 1, children: 0 } }, 2)).toBe(241);
    expect(totalPrice(ROOMS, {}, 3)).toBe(0);
  });
});

describe("validateSelection (HTL-16)", () => {
  it("needs at least one room", () => {
    expect(validateSelection(ROOMS, {})).toEqual({ rooms: ["Choose at least one room."] });
  });

  it("needs one adult in the whole reservation, not in every room", () => {
    expect(validateSelection(ROOMS, { a: { adults: 0, children: 1 }, b: { adults: 0, children: 2 } })).toEqual({
      rooms: ["Add at least one adult to the reservation."],
    });
    expect(validateSelection(ROOMS, { a: { adults: 0, children: 2 }, b: { adults: 1, children: 0 } })).toEqual({});
  });

  it("allows a room at its maximum occupancy and refuses one guest more", () => {
    expect(validateSelection(ROOMS, { a: { adults: 1, children: 1 } })).toEqual({});
    expect(validateSelection(ROOMS, { a: { adults: 2, children: 1 } })).toEqual({
      "rooms.a": ["Room 101 allows at most 2 guests."],
    });
  });
});

describe("toHoldBody and initialSelection", () => {
  it("sends only the chosen rooms with their guests", () => {
    expect(
      toHoldBody("hotel-1", "2030-12-20", "2030-12-23", ROOMS, { b: { adults: 2, children: 1 } }),
    ).toEqual({
      hotelId: "hotel-1",
      checkIn: "2030-12-20",
      checkOut: "2030-12-23",
      rooms: [{ roomId: "b", adults: 2, children: 1 }],
    });
  });

  it("pre-selects the free rooms from ?rooms= with one adult each and ignores rooms that are not free", () => {
    expect(initialSelection("b,zzz", ROOMS)).toEqual({ b: { adults: 1, children: 0 } });
    expect(initialSelection(undefined, ROOMS)).toEqual({});
  });
});
