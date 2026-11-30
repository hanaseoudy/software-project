import { validateImageFiles } from "./image-validation";

const file = (name: string, type: string, size = 1000) =>
  new File([new Uint8Array(size)], name, { type });

describe("GEN-08 image checks", () => {
  it("accepts JPG and PNG", () => {
    const r = validateImageFiles(
      [file("a.jpg", "image/jpeg"), file("b.png", "image/png")],
      0,
      5,
    );
    expect(r.valid).toHaveLength(2);
    expect(r.errors).toEqual([]);
  });
  it("rejects GIF", () => {
    expect(
      validateImageFiles([file("a.gif", "image/gif")], 0, 5).errors[0],
    ).toMatch(/JPG or PNG/);
  });
  it("rejects a file over 5 MB but accepts exactly 5 MB", () => {
    expect(
      validateImageFiles(
        [file("big.png", "image/png", 5 * 1024 * 1024 + 1)],
        0,
        5,
      ).valid,
    ).toHaveLength(0);
    expect(
      validateImageFiles([file("ok.png", "image/png", 5 * 1024 * 1024)], 0, 5)
        .valid,
    ).toHaveLength(1);
  });
  it("rejects a 6th image on a post", () => {
    expect(
      validateImageFiles([file("a.png", "image/png")], 5, 5).errors[0],
    ).toMatch(/Limit reached/);
  });
  it("allows only 1 airline logo", () => {
    expect(
      validateImageFiles([file("logo.png", "image/png")], 1, 1).valid,
    ).toHaveLength(0);
  });
});
