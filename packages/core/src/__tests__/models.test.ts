import { describe, it, expect } from "vitest";
import { ProjectProfileSchema } from "../models/project.js";
import { ReportSchema, AggregateMetricsSchema } from "../models/report.js";
import { ContributorProfileSchema } from "../models/contributor.js";

describe("ProjectProfileSchema", () => {
  const validMinimal = {
    name: "test-project",
    purpose: "testing",
    techStack: ["node"],
    architecturePattern: "monolith",
    developmentPhases: [],
    featureTimeline: [],
    repoStats: {
      totalCommits: 10,
      totalContributors: 2,
      totalPRs: 3,
      firstCommitDate: "2024-01-01",
      lastCommitDate: "2024-12-31",
      primaryLanguage: "TypeScript",
      languages: { TypeScript: 100 },
    },
    keyObservations: [],
    contributorsOfInterest: [],
    keyContributionShas: [],
  };

  it("accepts minimal valid data", () => {
    const result = ProjectProfileSchema.safeParse(validMinimal);
    expect(result.success).toBe(true);
  });

  it("coerces string numbers in repoStats", () => {
    const input = {
      ...validMinimal,
      repoStats: {
        totalCommits: "10",
        totalContributors: "2",
        totalPRs: "3",
        firstCommitDate: "2024-01-01",
        lastCommitDate: "2024-12-31",
        primaryLanguage: "TypeScript",
        languages: { TypeScript: "100" },
      },
    };
    const result = ProjectProfileSchema.safeParse(input);
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.repoStats.totalCommits).toBe(10);
    }
  });

  it("accepts null strings with defaults", () => {
    const input = {
      ...validMinimal,
      developmentPhases: [
        {
          name: null,
          period: null,
          description: null,
          commitRange: { start: null, end: null },
        },
      ],
    };
    const result = ProjectProfileSchema.safeParse(input);
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.developmentPhases[0].name).toBe("");
      expect(result.data.developmentPhases[0].commitRange.start).toBe("");
      expect(result.data.developmentPhases[0].keyContributors).toEqual([]);
    }
  });

  it("accepts null arrays as empty", () => {
    const input = {
      ...validMinimal,
      techStack: null,
      keyObservations: null,
      contributorsOfInterest: null,
      keyContributionShas: null,
    };
    const result = ProjectProfileSchema.safeParse(input);
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.techStack).toEqual([]);
    }
  });

  it("accepts null impact enum with default", () => {
    const input = {
      ...validMinimal,
      featureTimeline: [
        {
          name: null,
          description: null,
          startCommit: null,
          endCommit: null,
          startDate: null,
          endDate: null,
          contributors: null,
          impact: null,
          affectedAreas: null,
        },
      ],
    };
    const result = ProjectProfileSchema.safeParse(input);
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.featureTimeline[0].impact).toBe("medium");
    }
  });
});

describe("AggregateMetricsSchema", () => {
  it("accepts valid metrics", () => {
    const result = AggregateMetricsSchema.safeParse({
      totalContributionsAnalyzed: 5,
      qualityDistribution: { high: 3, low: 2 },
      riskDistribution: { low: 4, medium: 1 },
      typeDistribution: { feat: 2, fix: 3 },
      avgFilesPerCommit: 2.5,
      avgLinesPerCommit: 100,
      avgTestRatio: 0.3,
      totalCommitsInHistory: 10,
      commitsWithTestsInHistory: 2,
      historyTestCommitRatio: 20,
      analyzedContributionsWithTests: 1,
      analyzedContributionTestRatio: 50,
      historyAvgFilesPerCommit: 3.1,
      historyAvgLinesPerCommit: 120,
      avgFilesPerAnalyzedContribution: 2.5,
      avgLinesPerAnalyzedContribution: 100,
      avgPrTimeToMergeHours: 24,
      topContributorsByQuality: [{ username: "alice", score: 85 }],
      topChurnAreas: [{ area: "src/", churnScore: 0.8 }],
      velocityTrend: [{ period: "2024-Q1", commitCount: 10, linesChanged: 500 }],
      agentAssistedPercent: 15,
    });
    expect(result.success).toBe(true);
  });

  it("coerces string numbers", () => {
    const result = AggregateMetricsSchema.safeParse({
      totalContributionsAnalyzed: "5",
      qualityDistribution: { high: "3" },
      riskDistribution: { low: "4" },
      typeDistribution: { feat: "2" },
      avgFilesPerCommit: "2.5",
      avgLinesPerCommit: "100",
      avgTestRatio: "0.3",
      totalCommitsInHistory: "10",
      commitsWithTestsInHistory: "2",
      historyTestCommitRatio: "20",
      analyzedContributionsWithTests: "1",
      analyzedContributionTestRatio: "50",
      historyAvgFilesPerCommit: "3.1",
      historyAvgLinesPerCommit: "120",
      avgFilesPerAnalyzedContribution: "2.5",
      avgLinesPerAnalyzedContribution: "100",
      avgPrTimeToMergeHours: "24",
      topContributorsByQuality: [{ username: "alice", score: "85" }],
      topChurnAreas: [{ area: "src/", churnScore: "0.8" }],
      velocityTrend: [{ period: "2024-Q1", commitCount: "10", linesChanged: "500" }],
      agentAssistedPercent: "15",
    });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.totalContributionsAnalyzed).toBe(5);
      expect(result.data.avgFilesPerCommit).toBe(2.5);
    }
  });
});

describe("ReportSchema", () => {
  const validReport = {
    title: "Codebase Review",
    repository: "org/repo",
    generatedAt: "2025-01-01T00:00:00Z",
    analysisDurationSeconds: 120,
    executiveSummary: "Summary text",
    projectOverview: {
      name: "repo",
      purpose: "testing",
      techStack: ["node"],
      architecturePattern: "monolith",
      collaborationSummary: "Mostly solo work",
      collaborationEpisodes: [
        {
          title: "Bootstrap handoff",
          period: "2024-Q1",
          summary: "Alice handed documentation to Bob",
          contributors: ["alice", "bob"],
          areas: ["documentation"],
        },
      ],
      keyObservations: ["Large refactor without tests"],
      repoStats: {},
      developmentPhases: [
        {
          phase: "Bootstrap",
          period: "2024-Q1",
          summary: "Initial setup",
          keyContributors: ["alice"],
        },
      ],
      timelineSummary: [
        {
          feature: "auth",
          period: "2024-Q1",
          impact: "high",
          keyContributors: ["alice"],
        },
      ],
    },
    aggregateMetrics: {
      totalContributionsAnalyzed: 0,
      qualityDistribution: {},
      riskDistribution: {},
      typeDistribution: {},
      avgFilesPerCommit: 0,
      avgLinesPerCommit: 0,
      avgTestRatio: 0,
      totalCommitsInHistory: 0,
      commitsWithTestsInHistory: 0,
      historyTestCommitRatio: 0,
      analyzedContributionsWithTests: 0,
      analyzedContributionTestRatio: 0,
      historyAvgFilesPerCommit: 0,
      historyAvgLinesPerCommit: 0,
      avgFilesPerAnalyzedContribution: 0,
      avgLinesPerAnalyzedContribution: 0,
      avgPrTimeToMergeHours: 0,
      topContributorsByQuality: [],
      topChurnAreas: [],
      velocityTrend: [],
    },
    keyFindings: [],
    recommendations: [],
    contributorSummaries: [{
      username: "alice",
      role: "lead",
      score: 80,
      highlights: "platform",
      collaborationPattern: "lead",
      expertiseAreas: ["backend"],
      strengths: ["architecture"],
      improvements: ["testing"],
      activitySummary: "2024-Q1",
      deliveredFeatures: ["auth"],
      keyCommits: ["abc123 - feat: auth"],
      workedWith: ["bob"],
      sharedHotspots: ["mobile"],
    }],
    riskHeatmap: [],
  };

  it("accepts valid report", () => {
    const result = ReportSchema.safeParse(validReport);
    expect(result.success).toBe(true);
  });

  it("coerces analysisDurationSeconds from string", () => {
    const result = ReportSchema.safeParse({
      ...validReport,
      analysisDurationSeconds: "120",
    });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.analysisDurationSeconds).toBe(120);
    }
  });

  it("catches NaN to 0 for invalid numbers", () => {
    const result = ReportSchema.safeParse({
      ...validReport,
      analysisDurationSeconds: "not-a-number",
    });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.analysisDurationSeconds).toBe(0);
    }
  });
});

describe("ContributorProfileSchema", () => {
  it("accepts valid contributor", () => {
    const result = ContributorProfileSchema.safeParse({
      username: "alice",
      role: "core_maintainer",
      joinDate: "2024-01-01",
      lastActiveDate: "2024-12-31",
      totalCommits: 50,
      totalPRs: 10,
      totalReviews: 5,
      linesAdded: 5000,
      linesDeleted: 1000,
      expertiseAreas: ["frontend"],
      primaryFocus: "UI components",
      contributionTypes: { feat: 30, fix: 20 },
      collaborationPattern: "lead",
      activityPhases: [
        { period: "2024-Q1", focus: "setup", commitCount: 20, primaryContributionType: "feature" },
      ],
      codeQualityScore: 85,
      avgCommitSize: 100,
      testFileRatio: 0.3,
      avgPrTimeToMergeHours: 24,
      conventionalCommitRatio: 0.8,
      strengths: ["react", "testing"],
      areasForImprovement: ["documentation"],
      workedWith: ["bob"],
      sharedHotspots: ["frontend"],
      keyCommits: ["abc123"],
    });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.username).toBe("alice");
      expect(result.data.codeQualityScore).toBe(85);
    }
  });

  it("coerces string scores to numbers", () => {
    const result = ContributorProfileSchema.safeParse({
      codeQualityScore: "85",
      avgCommitSize: "100",
      testFileRatio: "0.3",
      avgPrTimeToMergeHours: "24",
      conventionalCommitRatio: "0.8",
    });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.codeQualityScore).toBe(85);
      expect(result.data.totalCommits).toBe(0); // default
    }
  });
});
