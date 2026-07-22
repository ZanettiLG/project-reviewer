import { describe, expect, it } from "vitest";
import { bucketArea, normalizeGitFilePath } from "../path-utils.js";

describe("path-utils", () => {
  it("normalizes git rename syntax to the destination path", () => {
    expect(normalizeGitFilePath("{assets => mobile}/app/home.dart")).toBe("mobile/app/home.dart");
    expect(normalizeGitFilePath("docs/{old => new}/guide.md")).toBe("docs/new/guide.md");
    expect(normalizeGitFilePath("docs/old.md => documentation/new.md")).toBe("documentation/new.md");
  });

  it("removes surrounding quotes and empty markers", () => {
    expect(normalizeGitFilePath('"documentation/readme.md"')).toBe("documentation/readme.md");
    expect(normalizeGitFilePath("-")).toBe("");
  });

  it("buckets normalized paths consistently", () => {
    expect(bucketArea("{assets => mobile}/app/home.dart")).toBe("mobile");
    expect(bucketArea("src/frontend/app.tsx")).toBe("src/frontend");
  });
});
