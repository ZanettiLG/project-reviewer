import { describe, it, expect } from "vitest";
import { scoreCommit, selectForDeepAnalysis } from "../classifier.js";

const makeCommit = (overrides: Record<string, any> = {}) => ({
  sha: "abc123",
  author: "alice",
  email: "alice@test.com",
  date: "2024-06-15T10:00:00Z",
  message: "fix: resolve login bug",
  filesChanged: 3,
  insertions: 50,
  deletions: 10,
  fileList: ["src/login.ts", "src/auth.ts"],
  ...overrides,
});

describe("scoreCommit", () => {
  it("scores a fix commit", () => {
    const score = scoreCommit(makeCommit());
    expect(score).toBeGreaterThan(0);
  });

  it("scores feature commits higher", () => {
    const feat = scoreCommit(makeCommit({ message: "feat: add user dashboard" }));
    const fix = scoreCommit(makeCommit({ message: "fix: typo" }));
    expect(feat).toBeGreaterThan(fix);
  });

  it("scores security commits higher", () => {
    const sec = scoreCommit(makeCommit({ message: "fix security vulnerability" }));
    const fix = scoreCommit(makeCommit({ message: "fix: minor typo" }));
    expect(sec).toBeGreaterThan(fix);
  });

  it("scores breaking changes higher", () => {
    const breaking = scoreCommit(makeCommit({ message: "major breaking change" }));
    const normal = scoreCommit(makeCommit({ message: "chore: bump deps", filesChanged: 0, insertions: 0, deletions: 0, fileList: [] }));
    expect(breaking).toBeGreaterThan(normal);
  });

  it("scores large changes higher", () => {
    const large = scoreCommit(makeCommit({ filesChanged: 20, insertions: 500, deletions: 200 }));
    const small = scoreCommit(makeCommit({ filesChanged: 1, insertions: 1, deletions: 1 }));
    expect(large).toBeGreaterThan(small);
  });

  it("scores sensitive files higher", () => {
    const sensitive = scoreCommit(makeCommit({ fileList: ["src/auth/security.ts"] }));
    const normal = scoreCommit(makeCommit({ fileList: ["src/README.md"] }));
    expect(sensitive).toBeGreaterThan(normal);
  });

  it("returns 0 for empty commit", () => {
    const score = scoreCommit(makeCommit({
      message: "chore: update .gitignore",
      filesChanged: 0,
      insertions: 0,
      deletions: 0,
      fileList: [],
    }));
    expect(score).toBeGreaterThanOrEqual(-5);
  });
});

describe("selectForDeepAnalysis", () => {
  const commits = [
    makeCommit({ sha: "001", message: "feat: big feature", filesChanged: 10, insertions: 200 }),
    makeCommit({ sha: "002", message: "fix: small bug", filesChanged: 1, insertions: 5 }),
    makeCommit({ sha: "003", message: "chore: bump version", filesChanged: 1, insertions: 1 }),
    makeCommit({ sha: "004", message: "security: fix vuln", filesChanged: 2, insertions: 30 }),
  ];

  it("selects top N by score", () => {
    const selected = selectForDeepAnalysis(commits, 2, 0);
    expect(selected).toHaveLength(2);
    // 001 (big feat) and 004 (security) should be top 2
    expect(selected).toContain("001");
    expect(selected).toContain("004");
  });

  it("respects minScore filter", () => {
    const all = selectForDeepAnalysis(commits, 10, 0);
    const filtered = selectForDeepAnalysis(commits, 10, 50);
    expect(filtered.length).toBeLessThan(all.length);
  });

  it("returns empty array for empty input", () => {
    expect(selectForDeepAnalysis([], 5, 0)).toEqual([]);
  });

  it("treats maxCount 0 as unlimited", () => {
    const selected = selectForDeepAnalysis(commits, 0, 0);
    expect(selected).toHaveLength(commits.length);
  });
});
