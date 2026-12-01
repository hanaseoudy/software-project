import { describeTiers, hasShownFieldError, toPoliciesBody, validatePolicies, type PoliciesValues, type TierRow } from "./policy-rules";

const row = (days: string, refund: string): TierRow => ({ key: `${days}-${refund}`, days, refund, saved: false });
const values = (tiers: TierRow[], times = { checkInTime: "14:00", checkOutTime: "12:00" }): PoliciesValues => ({ ...times, tiers });

describe("validatePolicies (HTL-09, HTL-10)", () => {
  it("accepts HH:mm times and tiers at the limits (0 days, 0% and 100%)", () => {
    expect(validatePolicies(values([row("0", "0"), row("30", "100")]))).toEqual({});
    expect(validatePolicies(values([]))).toEqual({});
  });

  it("needs both times", () => {
    expect(validatePolicies(values([], { checkInTime: "", checkOutTime: "25:00" }))).toEqual({
      checkInTime: ["Choose a check-in time."],
      checkOutTime: ["Choose a check-out time."],
    });
  });

  it("refuses days that are negative, not whole or used twice, per row", () => {
    expect(validatePolicies(values([row("-1", "50"), row("2.5", "50"), row("7", "50"), row("7", "20")]))).toEqual({
      "cancellationTiers.0.daysBeforeCheckIn": ["Enter a whole number of days, 0 or more."],
      "cancellationTiers.1.daysBeforeCheckIn": ["Enter a whole number of days, 0 or more."],
      "cancellationTiers.3.daysBeforeCheckIn": ["Another tier already uses 7 days."],
    });
  });

  it("refuses a refund just past 0–100", () => {
    expect(validatePolicies(values([row("1", "100.01"), row("2", "-0.5"), row("3", "")]))).toEqual({
      "cancellationTiers.0.refundPercentage": ["Enter a refund from 0 to 100."],
      "cancellationTiers.1.refundPercentage": ["Enter a refund from 0 to 100."],
      "cancellationTiers.2.refundPercentage": ["Enter a refund from 0 to 100."],
    });
  });

  it("allows 20 tiers but not 21", () => {
    const many = (n: number) => Array.from({ length: n }, (_, i) => row(String(i), "10"));
    expect(validatePolicies(values(many(20)))).toEqual({});
    expect(validatePolicies(values(many(21))).cancellationTiers).toEqual(["Use at most 20 tiers."]);
  });
});

describe("toPoliciesBody", () => {
  it("sends both times and the complete tier list as numbers", () => {
    expect(toPoliciesBody(values([row("14", "100"), row("0", "25.5")]))).toEqual({
      checkInTime: "14:00",
      checkOutTime: "12:00",
      cancellationTiers: [
        { daysBeforeCheckIn: 14, refundPercentage: 100 },
        { daysBeforeCheckIn: 0, refundPercentage: 25.5 },
      ],
    });
  });
});

describe("describeTiers (FLT-09 selection rule)", () => {
  it("uses the tier with the highest threshold not above the days left, and 0% below the lowest", () => {
    expect(
      describeTiers([
        { daysBeforeCheckIn: 7, refundPercentage: 50 },
        { daysBeforeCheckIn: 14, refundPercentage: 100 },
        { daysBeforeCheckIn: 2, refundPercentage: 10 },
      ]),
    ).toEqual([
      "Cancel 14 days or more before check-in: 100% refund.",
      "Cancel 7 to 13 days before check-in: 50% refund.",
      "Cancel 2 to 6 days before check-in: 10% refund.",
      "Cancel 0 to 1 day before check-in: no refund (0%).",
    ]);
  });

  it("handles a 0-day tier, single days and no tiers", () => {
    expect(
      describeTiers([
        { daysBeforeCheckIn: 1, refundPercentage: 20 },
        { daysBeforeCheckIn: 0, refundPercentage: 0 },
      ]),
    ).toEqual(["Cancel 1 day or more before check-in: 20% refund.", "Cancel 0 days before check-in: 0% refund."]);
    expect(describeTiers([{ daysBeforeCheckIn: 1, refundPercentage: 20 }])).toEqual([
      "Cancel 1 day or more before check-in: 20% refund.",
      "Cancel 0 days before check-in: no refund (0%).",
    ]);
    expect(describeTiers([])).toEqual(["No tiers: cancellations get no refund (0%)."]);
  });
});

describe("hasShownFieldError", () => {
  it("knows which backend keys the form can show", () => {
    expect(hasShownFieldError({ checkInTime: ["x"] })).toBe(true);
    expect(hasShownFieldError({ "cancellationTiers.2.refundPercentage": ["x"] })).toBe(true);
    expect(hasShownFieldError({ policies: ["x"] })).toBe(true);
    expect(hasShownFieldError({ timezone: ["x"] })).toBe(false);
    expect(hasShownFieldError({})).toBe(false);
  });
});
