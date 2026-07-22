import { describe, it, expect } from "vitest";
import { computeProjectScorecard, computeContributorScorecard } from "../scorecard.js";

const minimalState = {
  preComputedMetrics: {
    typeDistribution: { feat: 10, fix: 5, refactor: 3, docs: 2, test: 1, chore: 1, other: 3 },
    commitsPerMonth: [{ month: "2024-01", count: 5, linesAdded: 100, linesDeleted: 20 }],
    commitsPerAuthor: [{ username: "alice", commits: 10, linesAdded: 100, linesDeleted: 20, files: ["a.ts"] }],
    fileChurn: [{ path: "src/a.ts", changes: 5, authors: ["alice"], lastTouched: "2024-06-01" }],
  },
  architectureMetrics: { couplingScore: 30, layerViolations: 2, testRatio: 40, architecturePattern: "monolith", moduleCount: 5, circularDeps: [], moduleSize: { avg: 10, median: 8, outliers: [] }, layerStructure: {} },
  securityFindings: [],
  areaOwnership: [{ area: "src", totalCommits: 10, uniqueAuthors: 2, busFactor: 2, topContributors: [{ author: "alice", commitShare: 0.7, isCritical: false }], riskLevel: "medium" as const }],
  handoffs: [{ area: "src", fromAuthor: "alice", toAuthor: "bob", handoffDate: "2024-06-01", fromLastCommit: "2024-03-01", gapDays: 92, handoffType: "smooth" as const, confidence: "high" as const }],
  collaborationMetrics: { totalContributors: 2, busFactorAreas: 0, handoffCount: 1, smoothHandoffRatio: 1, ownershipConcentration: 0, soloContributorRatio: 0 },
} as any;

describe("computeProjectScorecard", () => {
  it("returns overall score", () => {
    const result = computeProjectScorecard(minimalState);
    expect(result.overall).toBeGreaterThanOrEqual(0);
    expect(result.overall).toBeLessThanOrEqual(100);
  });

  it("returns all 6 dimensions", () => {
    const result = computeProjectScorecard(minimalState);
    expect(result.dimensions.technical_quality).toBeGreaterThanOrEqual(0);
    expect(result.dimensions.testing_reliability).toBeGreaterThanOrEqual(0);
    expect(result.dimensions.security_robustness).toBeGreaterThanOrEqual(0);
    expect(result.dimensions.architecture).toBeGreaterThanOrEqual(0);
    expect(result.dimensions.development_flow).toBeGreaterThanOrEqual(0);
    expect(result.dimensions.collaboration).toBeGreaterThanOrEqual(0);
  });

  it("penalizes security findings", () => {
    const stateWithSec = {
      ...minimalState,
      securityFindings: [{ severity: "critical", type: "secret", file: ".env", description: "test", evidence: "test" }],
    };
    const result = computeProjectScorecard(stateWithSec);
    expect(result.dimensions.security_robustness).toBeLessThan(100);
  });

  it('classifies dimensions correctly', () => {
    const result = computeProjectScorecard(minimalState);
    const dims = Object.values(result.dimensionDetails);
    for (const d of dims) {
      expect(["green", "yellow", "orange", "red"]).toContain(d.classification);
    }
  });
});

describe("computeContributorScorecard", () => {
  const profile = { username: "alice", score: 70, totalCommits: 50, collaborationPattern: "reviewer", workedWith: ["bob"], testCommitRatio: 0.3, avgCommitSize: 60 };
  const timeline = {
    totalActiveMonths: 6, areaTimeline: [{ area: "src", firstTouched: "", lastTouched: "", totalCommits: 30 }],
    activityPhases: [{ id: "p1", label: "Active", dateRange: { start: "", end: "" }, commitCount: 30, primaryAreas: ["src"], intensity: "high" as const }],
    intensity: { peakMonth: { month: "2024-01", commits: 10 }, avgCommitsPerActiveMonth: 8, consistencyScore: 80 },
  };

  it("returns overall score", () => {
    const result = computeContributorScorecard(profile, timeline);
    expect(result.overall).toBeGreaterThanOrEqual(0);
    expect(result.overall).toBeLessThanOrEqual(100);
  });

  it("returns all 6 dimensions", () => {
    const result = computeContributorScorecard(profile, timeline);
    expect(result.dimensions.code_quality).toBeGreaterThanOrEqual(0);
    expect(result.dimensions.consistency).toBeGreaterThanOrEqual(0);
    expect(result.dimensions.breadth_depth).toBeGreaterThanOrEqual(0);
    expect(result.dimensions.collaboration).toBeGreaterThanOrEqual(0);
    expect(result.dimensions.longevity).toBeGreaterThanOrEqual(0);
    expect(result.dimensions.test_awareness).toBeGreaterThanOrEqual(0);
  });

  it("handles minimal data", () => {
    const result = computeContributorScorecard({ username: "alice", score: 50 }, {});
    expect(result.overall).toBeGreaterThanOrEqual(0);
  });

  it("treats insufficient evidence collaboration as neutral", () => {
    const result = computeContributorScorecard({
      username: "alice",
      score: 50,
      collaborationPattern: "insufficient_evidence",
    }, {});

    expect(result.dimensions.collaboration).toBe(55);
    expect(result.confidence).toBe("low");
  });
});
