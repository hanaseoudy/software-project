import { moderatorLabel, parseTypeParam, providerLabel, providersApiPath, providersHref } from "./provider-types";

describe("ACC-13: moderator label", () => {
  it("shows the name and email, and the status only when the account is not active", () => {
    const mona = { id: "u1", name: "Mona Adel", email: "mona@example.com", status: "active" };
    expect(moderatorLabel(mona)).toBe("Mona Adel (mona@example.com)");
    expect(moderatorLabel({ ...mona, status: "deactivated" })).toBe("Mona Adel (mona@example.com), Deactivated");
  });
});

describe("ACC-15: providers page URL", () => {
  it("reads ?type=, defaulting to airlines", () => {
    expect(parseTypeParam("hotel")).toBe("hotel");
    expect(parseTypeParam("airline")).toBe("airline");
    expect(parseTypeParam(undefined)).toBe("airline");
    expect(parseTypeParam("bus")).toBe("airline");
    expect(parseTypeParam(["hotel", "airline"])).toBe("hotel");
  });

  it("builds the page URL without the default tab or page 1", () => {
    expect(providersHref("airline", 1)).toBe("/admin/system/providers");
    expect(providersHref("airline", 2)).toBe("/admin/system/providers?page=2");
    expect(providersHref("hotel", 3)).toBe("/admin/system/providers?type=hotel&page=3");
  });

  it("uses the admin list for each type, always with the page", () => {
    expect(providersApiPath("airline", 1)).toBe("/airlines?page=1");
    expect(providersApiPath("hotel", 2)).toBe("/hotels?page=2");
  });

  it("shows the airline code after the name", () => {
    expect(providerLabel({ id: "a1", name: "EgyptAir", code: "MS", isActive: true })).toBe("EgyptAir (MS)");
    expect(providerLabel({ id: "h1", name: "Nile Palace", isActive: true })).toBe("Nile Palace");
  });
});
