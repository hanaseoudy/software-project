import { groupPostErrors, normalizeTag, tagProblem, validatePost } from "./post-rules";

describe("post rules (BLG-01, BLG-08: the backend's CreatePostDto limits)", () => {
  it("BLG-01: title and body are required after trimming", () => {
    expect(validatePost({ title: "  ", content: "\n ", tags: [] })).toEqual({
      title: ["Title is required"],
      content: ["Body is required"],
    });
    expect(validatePost({ title: "Luxor", content: "Karnak", tags: [] })).toEqual({});
  });

  it("BLG-01: the trimmed title may have 200 characters, not 201", () => {
    expect(validatePost({ title: ` ${"t".repeat(200)} `, content: "x", tags: [] })).toEqual({});
    expect(validatePost({ title: "t".repeat(201), content: "x", tags: [] })).toEqual({
      title: ["Title must be at most 200 characters"],
    });
  });

  it("counts characters like the backend, not UTF-16 units", () => {
    expect(validatePost({ title: "😀".repeat(200), content: "x", tags: [] })).toEqual({});
  });

  it("BLG-08: tags are stored trimmed and lowercase", () => {
    expect(normalizeTag("  Egypt ")).toBe("egypt");
  });

  it("BLG-08: a tag has at most 30 characters and a post at most 5 tags; a duplicate is kept once", () => {
    expect(tagProblem("a".repeat(30), [])).toBeNull();
    expect(tagProblem("a".repeat(31), [])).toBe("Each tag must be at most 30 characters");
    expect(tagProblem("f", ["a", "b", "c", "d"])).toBeNull();
    expect(tagProblem("f", ["a", "b", "c", "d", "e"])).toBe("A post can have at most 5 tags");
    expect(tagProblem("egypt", ["egypt"])).toBe("duplicate");
  });

  it("puts backend keys such as tags.0 under the tags field", () => {
    expect(groupPostErrors({ "tags.0": ["Tags cannot be empty"], tags: ["A post can have at most 5 tags"], title: ["x"] })).toEqual({
      tags: ["Tags cannot be empty", "A post can have at most 5 tags"],
      title: ["x"],
    });
  });
});
