import { describe, it, expect } from "vitest";
import {
  smartTruncateDiff,
  computeQuantitative,
  isTestFile,
  isConfigFile,
} from "../dispatch.js";

describe("smartTruncateDiff", () => {
  it("does not truncate short diffs", () => {
    const diff = "diff --git a/a.ts b/a.ts\n@@ -1 +1 @@\n-old\n+new";
    expect(smartTruncateDiff(diff, 8000)).toBe(diff);
  });

  it("does not truncate when maxChars is unlimited", () => {
    const diff = "diff --git a/a.ts b/a.ts\n" + "x".repeat(500);
    expect(smartTruncateDiff(diff, 0)).toBe(diff);
  });

  it("truncates long diffs evenly across files", () => {
    const diff = "prefix\ndiff --git a/a.ts b/a.ts\n" + "x".repeat(200) + "\ndiff --git a/b.ts b/b.ts\n" + "y".repeat(200);
    const result = smartTruncateDiff(diff, 100);
    expect(result.length).toBeLessThan(diff.length);
    expect(result).toContain("diff --git a/a.ts");
    expect(result).toContain("diff --git a/b.ts");
  });

  it("handles diff with single file", () => {
    const diff = "diff --git a/a.ts b/a.ts\ncontent\nmore\n";
    const result = smartTruncateDiff(diff, 5);
    expect(result.length).toBeLessThan(diff.length);
  });
});

describe("computeQuantitative", () => {
  it("computes metrics from commit data", () => {
    const result = computeQuantitative({
      filesChanged: 3,
      insertions: 100,
      deletions: 20,
      fileList: ["src/a.ts", "src/__tests__/a.test.ts", ".github/workflows/ci.yml"],
    });
    expect(result.filesChanged).toBe(3);
    expect(result.linesAdded).toBe(100);
    expect(result.testFilesTouched).toBe(1);
    expect(result.ciFilesTouched).toBe(1);
  });

  it("handles file list with binary files", () => {
    const result = computeQuantitative({
      filesChanged: 2,
      insertions: 0,
      deletions: 0,
      fileList: ["image.png", "font.woff2"],
    });
    expect(result.binaryFilesTouched).toBe(2);
  });

  it("handles empty file list", () => {
    const result = computeQuantitative({
      filesChanged: 0,
      insertions: 0,
      deletions: 0,
      fileList: [],
    });
    expect(result.filesChanged).toBe(0);
  });

  it("handles zero insertions+deletions for lineRatio", () => {
    const result = computeQuantitative({
      filesChanged: 1,
      insertions: 0,
      deletions: 0,
      fileList: ["a.ts"],
    });
    expect(result.lineRatio).toBe(0);
  });
});

describe("isTestFile / isConfigFile", () => {
  it("identifies .test.ts files", () => {
    expect(isTestFile("src/foo.test.ts")).toBe(true);
    expect(isTestFile("src/foo.spec.tsx")).toBe(true);
    expect(isTestFile("src/__tests__/foo.ts")).toBe(true);
    expect(isTestFile("src/foo.ts")).toBe(false);
  });

  it("identifies config files", () => {
    expect(isConfigFile("package.json")).toBe(true);
    expect(isConfigFile(".eslintrc.yaml")).toBe(true);
    expect(isConfigFile("src/index.ts")).toBe(false);
  });
});
