import { localToUtcMs } from "./local-time";

describe("FLT-03: airport-local time to UTC", () => {
  it("converts with the offset of the airport's time zone", () => {
    // Cairo is UTC+2 in winter, Dubai UTC+4, London UTC+0, New York UTC-5.
    expect(localToUtcMs("2026-12-05T10:00", "Africa/Cairo")).toBe(Date.UTC(2026, 11, 5, 8, 0));
    expect(localToUtcMs("2026-12-05T10:00", "Asia/Dubai")).toBe(Date.UTC(2026, 11, 5, 6, 0));
    expect(localToUtcMs("2026-12-05T10:00", "Europe/London")).toBe(Date.UTC(2026, 11, 5, 10, 0));
    expect(localToUtcMs("2026-12-05T10:00", "America/New_York")).toBe(Date.UTC(2026, 11, 5, 15, 0));
  });

  it("uses the summer offset in summer", () => {
    expect(localToUtcMs("2026-07-05T10:00", "Europe/London")).toBe(Date.UTC(2026, 6, 5, 9, 0));
  });

  it("returns null for text that is not a real local date and time", () => {
    expect(localToUtcMs("", "Africa/Cairo")).toBeNull();
    expect(localToUtcMs("2026-12-05", "Africa/Cairo")).toBeNull();
    expect(localToUtcMs("2026-02-30T10:00", "Africa/Cairo")).toBeNull();
    expect(localToUtcMs("2026-12-05T25:00", "Africa/Cairo")).toBeNull();
  });

  it("returns null for an unknown time zone", () => {
    expect(localToUtcMs("2026-12-05T10:00", "Not/AZone")).toBeNull();
  });

  it("compares two airports in UTC, not as written", () => {
    // 10:00 in Dubai (06:00 UTC) is before 07:00 in Cairo (05:00 UTC)? No: 06:00 is after 05:00.
    const dep = localToUtcMs("2026-12-05T10:00", "Asia/Dubai")!;
    const arr = localToUtcMs("2026-12-05T07:00", "Africa/Cairo")!;
    expect(arr).toBeLessThan(dep);
  });
});
