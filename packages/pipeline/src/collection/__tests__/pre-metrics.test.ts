import { describe, it, expect } from "vitest";
import { computePreMetrics } from "../pre-metrics.js";

const makeCommit = (overrides: Record<string, any> = {}) => ({
  sha: "abc",
  author: "alice",
  email: "alice@test.com",
  date: "2024-06-15T10:00:00Z",
  message: "feat: add feature",
  filesChanged: 2,
  insertions: 100,
  deletions: 20,
  fileList: ["src/a.ts", "src/b.ts"],
  ...overrides,
});

describe("computePreMetrics", () => {
  it("computes commits per month", () => {
    const r = computePreMetrics([
      makeCommit({ date: "2024-06-01T00:00:00Z" }),
      makeCommit({ date: "2024-06-15T00:00:00Z" }),
      makeCommit({ date: "2024-07-01T00:00:00Z" }),
    ], []);
    expect(r.commitsPerMonth).toHaveLength(2);
    expect(r.commitsPerMonth[0].month).toBe("2024-06");
    expect(r.commitsPerMonth[0].count).toBe(2);
    expect(r.commitsPerMonth[1].month).toBe("2024-07");
    expect(r.commitsPerMonth[1].count).toBe(1);
  });

  it("computes commits per author sorted by count desc", () => {
    const r = computePreMetrics([
      makeCommit({ author: "alice", insertions: 50, fileList: ["a.ts"] }),
      makeCommit({ author: "bob", insertions: 30, fileList: ["b.ts"] }),
      makeCommit({ author: "alice", insertions: 20, fileList: ["c.ts"] }),
    ], []);
    expect(r.commitsPerAuthor).toHaveLength(2);
    expect(r.commitsPerAuthor[0].username).toBe("alice");
    expect(r.commitsPerAuthor[0].commits).toBe(2);
    expect(r.commitsPerAuthor[0].linesAdded).toBe(70);
    expect(r.commitsPerAuthor[1].username).toBe("bob");
    expect(r.commitsPerAuthor[1].commits).toBe(1);
  });

  it("computes file churn sorted by changes desc", () => {
    const r = computePreMetrics([
      makeCommit({ fileList: ["src/a.ts", "src/b.ts"] }),
      makeCommit({ fileList: ["src/a.ts"] }),
    ], []);
    const top = r.fileChurn[0];
    expect(top.path).toBe("src/a.ts");
    expect(top.changes).toBe(2);
  });

  it("normalizes renamed paths before churn aggregation", () => {
    const r = computePreMetrics([
      makeCommit({ fileList: ["{assets => mobile}/app/home.dart"] }),
      makeCommit({ fileList: ["mobile/app/home.dart"] }),
    ], []);

    expect(r.fileChurn[0]).toMatchObject({
      path: "mobile/app/home.dart",
      changes: 2,
    });
  });

  it("classifies commit types", () => {
    const r = computePreMetrics([
      makeCommit({ message: "feat: add x" }),
      makeCommit({ message: "fix: bug y" }),
      makeCommit({ message: "refactor: clean z" }),
      makeCommit({ message: "docs: readme" }),
      makeCommit({ message: "chore: deps" }),
      makeCommit({ message: "random message" }),
    ], []);
    expect(r.typeDistribution.feature).toBe(1);
    expect(r.typeDistribution.fix).toBe(1);
    expect(r.typeDistribution.refactor).toBe(1);
    expect(r.typeDistribution.docs).toBe(1);
    expect(r.typeDistribution.chore).toBe(1);
    expect(r.typeDistribution.other).toBe(1);
  });

  it("handles empty commits", () => {
    const r = computePreMetrics([], []);
    expect(r.commitsPerMonth).toEqual([]);
    expect(r.commitsPerAuthor).toEqual([]);
    expect(r.fileChurn).toEqual([]);
    expect(r.typeDistribution.other).toBe(0);
  });

  describe("prsPerAuthor", () => {
    it("counts prs authored", () => {
      const r = computePreMetrics([], [
        { author: "alice", reviewers: [] },
        { author: "alice", reviewers: [] },
        { author: "bob", reviewers: [] },
      ]);
      const alice = r.prsPerAuthor.find((a) => a.username === "alice")!;
      const bob = r.prsPerAuthor.find((a) => a.username === "bob")!;
      expect(alice.prsAuthored).toBe(2);
      expect(bob.prsAuthored).toBe(1);
    });

    it("counts reviews separately from authoring", () => {
      const r = computePreMetrics([], [
        { author: "alice", reviewers: ["bob", "carol"] },
        { author: "bob", reviewers: ["alice"] },
      ]);
      const alice = r.prsPerAuthor.find((a) => a.username === "alice")!;
      const bob = r.prsPerAuthor.find((a) => a.username === "bob")!;
      expect(alice.prsAuthored).toBe(1);
      expect(alice.prsReviewed).toBe(1);
      expect(bob.prsAuthored).toBe(1);
      expect(bob.prsReviewed).toBe(1);
    });

    it("does not count author as reviewer on their own PR", () => {
      const r = computePreMetrics([], [
        { author: "alice", reviewers: ["alice"] },
      ]);
      const alice = r.prsPerAuthor.find((a) => a.username === "alice")!;
      expect(alice.prsAuthored).toBe(1);
      expect(alice.prsReviewed).toBe(0);
    });

    it("ignores unknown authors", () => {
      const r = computePreMetrics([], [
        { author: "unknown", reviewers: ["unknown"] },
      ]);
      expect(r.prsPerAuthor).toHaveLength(0);
    });

    it("resolves canonical usernames via authorIdentityMap", () => {
      const authorIdentityMap = {
        "Alice Dev": {
          canonicalUsername: "Alice Dev",
          aliases: ["Alice Dev", "alice-gh"],
          emails: ["alice@test.com"],
          githubLogins: ["alice-gh"],
          firstCommitDate: "",
          lastCommitDate: "",
        },
      };
      const r = computePreMetrics([], [
        { author: "alice-gh", reviewers: [] },
      ], authorIdentityMap);
      // alice-gh resolves to "Alice Dev"
      const entry = r.prsPerAuthor.find((a) => a.username === "Alice Dev")!;
      expect(entry).toBeDefined();
      expect(entry.prsAuthored).toBe(1);
    });

    it("sorts by total activity (authored + reviewed) desc", () => {
      const r = computePreMetrics([], [
        { author: "alice", reviewers: ["bob"] },
        { author: "alice", reviewers: [] },
        { author: "bob", reviewers: [] },
      ]);
      // alice: 2 authored, 0 reviewed = 2; bob: 1 authored, 1 reviewed = 2 — alice first (inserted first)
      expect(r.prsPerAuthor[0].username).toBe("alice");
    });

    it("returns empty prsPerAuthor when prs is empty", () => {
      const r = computePreMetrics([makeCommit()], []);
      expect(r.prsPerAuthor).toEqual([]);
    });
  });
});
