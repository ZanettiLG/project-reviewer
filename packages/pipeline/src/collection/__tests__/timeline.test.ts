import { describe, it, expect } from "vitest";
import { buildCollaboratorTimeline } from "../timeline.js";

const commits = [
  { sha: "a", author: "alice", email: "a@t.com", date: "2024-01-05", message: "feat: init", filesChanged: 1, insertions: 10, deletions: 0, fileList: ["src/a.ts"] },
  { sha: "b", author: "alice", email: "a@t.com", date: "2024-02-10", message: "fix: bug", filesChanged: 1, insertions: 5, deletions: 2, fileList: ["src/b.ts"] },
  { sha: "c", author: "bob", email: "b@t.com", date: "2024-06-15", message: "feat: feature", filesChanged: 2, insertions: 20, deletions: 10, fileList: ["src/a.ts", "src/b.ts"] },
];

const blocks = [
  { id: "block-001", label: "2024", type: "temporal" as const, confidence: "medium" as const, dateRange: { start: "2024-01-01", end: "2024-12-31" }, stats: { totalCommits: 3, totalAuthors: 2, totalFiles: 2, linesAdded: 35, linesDeleted: 12 } },
];

const identityMap = {
  "alice": { canonicalUsername: "alice", aliases: ["alice"], emails: ["a@t.com"], githubLogins: [], firstCommitDate: "2024-01-05", lastCommitDate: "2024-02-10" },
  "bob": { canonicalUsername: "bob", aliases: ["bob"], emails: ["b@t.com"], githubLogins: [], firstCommitDate: "2024-06-15", lastCommitDate: "2024-06-15" },
};

describe("buildCollaboratorTimeline", () => {
  it("builds timelines for all contributors", () => {
    const result = buildCollaboratorTimeline(commits, blocks, identityMap);
    expect(result.size).toBe(2);
    expect(result.has("alice")).toBe(true);
    expect(result.has("bob")).toBe(true);
  });

  it("computes first and last commit dates", () => {
    const result = buildCollaboratorTimeline(commits, blocks, identityMap);
    const alice = result.get("alice")!;
    expect(alice.firstCommitDate).toBe("2024-01-05");
    expect(alice.lastCommitDate).toBe("2024-02-10");
  });

  it("computes commits by block", () => {
    const result = buildCollaboratorTimeline(commits, blocks, identityMap);
    const alice = result.get("alice")!;
    expect(alice.commitsByBlock.length).toBe(1);
    expect(alice.commitsByBlock[0].commitCount).toBe(2);
  });

  it("computes intensity metrics", () => {
    const result = buildCollaboratorTimeline(commits, blocks, identityMap);
    const alice = result.get("alice")!;
    expect(alice.intensity.avgCommitsPerActiveMonth).toBeGreaterThan(0);
    expect(alice.intensity.consistencyScore).toBeGreaterThanOrEqual(0);
    expect(["low", "medium", "high"]).toContain(alice.confidence);
  });

  it("computes area timeline", () => {
    const result = buildCollaboratorTimeline(commits, blocks, identityMap);
    const alice = result.get("alice")!;
    expect(alice.areaTimeline.length).toBeGreaterThanOrEqual(1);
    expect(alice.areaTimeline[0].totalCommits).toBeGreaterThanOrEqual(1);
    expect(alice.activityPhases.length).toBeGreaterThanOrEqual(1);
    expect(["low", "medium", "high"]).toContain(alice.activityPhases[0].confidence);
  });

  it("returns empty map for empty commits", () => {
    const result = buildCollaboratorTimeline([], blocks, {});
    expect(result.size).toBe(0);
  });
});
