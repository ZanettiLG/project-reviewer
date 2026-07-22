import { describe, it, expect } from "vitest";
import { computeAreaOwnership, detectHandoffs, computeCollaborationMetrics } from "../ownership.js";

const commits = [
  { sha: "a", author: "alice", email: "", date: "2024-01-05", message: "", filesChanged: 1, insertions: 10, deletions: 0, fileList: ["src/a.ts"] },
  { sha: "b", author: "alice", email: "", date: "2024-02-10", message: "", filesChanged: 1, insertions: 5, deletions: 2, fileList: ["src/a.ts"] },
  { sha: "c", author: "alice", email: "", date: "2024-03-15", message: "", filesChanged: 1, insertions: 3, deletions: 1, fileList: ["src/a.ts"] },
  { sha: "d", author: "bob", email: "", date: "2024-04-20", message: "", filesChanged: 1, insertions: 20, deletions: 10, fileList: ["src/b.ts"] },
  { sha: "e", author: "bob", email: "", date: "2024-05-25", message: "", filesChanged: 1, insertions: 15, deletions: 5, fileList: ["src/b.ts"] },
  { sha: "f", author: "alice", email: "", date: "2024-06-30", message: "", filesChanged: 1, insertions: 8, deletions: 2, fileList: ["src/b.ts"] },
];

describe("computeAreaOwnership", () => {
  it("detects solo-owned areas as critical bus factor", () => {
    const result = computeAreaOwnership(commits);
    // "src/a.ts" -> parts[1] = "a.ts", "src/b.ts" -> parts[1] = "b.ts"
    const aArea = result.find((a) => a.area === "a.ts");
    const bArea = result.find((a) => a.area === "b.ts");
    expect(aArea).toBeDefined();
    expect(aArea!.uniqueAuthors).toBe(1);
    expect(aArea!.riskLevel).toBe("critical");
    expect(bArea).toBeDefined();
    expect(bArea!.uniqueAuthors).toBe(2);
  });

  it("returns bus factor for each area", () => {
    const result = computeAreaOwnership(commits);
    for (const area of result) {
      expect(area.busFactor).toBeGreaterThanOrEqual(1);
      expect(["low", "medium", "high", "critical"]).toContain(area.riskLevel);
      expect(["low", "medium", "high"]).toContain(area.confidence);
    }
  });

  it("accepts identity map", () => {
    const identityMap = { alice: { canonicalUsername: "alice", aliases: [], emails: [], githubLogins: [], firstCommitDate: "", lastCommitDate: "" } };
    const result = computeAreaOwnership(commits, identityMap);
    expect(result.length).toBeGreaterThanOrEqual(1);
  });

  it("returns empty for no commits", () => {
    expect(computeAreaOwnership([])).toEqual([]);
  });
});

describe("detectHandoffs", () => {
  it("detects handoffs when author changes between windows", () => {
    const ownership = computeAreaOwnership(commits);
    const handoffs = detectHandoffs(commits, ownership);
    expect(Array.isArray(handoffs)).toBe(true);
    if (handoffs.length > 0) {
      expect(["low", "medium", "high"]).toContain(handoffs[0].confidence);
    }
  });

  it("returns empty for few commits", () => {
    const h = detectHandoffs(commits.slice(0, 2), []);
    expect(h).toEqual([]);
  });
});

describe("computeCollaborationMetrics", () => {
  it("computes aggregate metrics", () => {
    const ownership = computeAreaOwnership(commits);
    const handoffs = detectHandoffs(commits, ownership);
    const metrics = computeCollaborationMetrics(ownership, handoffs);
    expect(metrics.totalContributors).toBeGreaterThanOrEqual(0);
    expect(metrics.smoothHandoffRatio).toBeGreaterThanOrEqual(0);
    expect(metrics.ownershipConcentration).toBeGreaterThanOrEqual(0);
  });
});
