import { describe, expect, it } from "vitest";
import { buildAggregateMetrics, buildContributorSummaries, normalizeReport } from "../synthesis.js";

describe("buildAggregateMetrics", () => {
  it("derives deterministic aggregate metrics from analyzed state", () => {
    const aggregate = buildAggregateMetrics({
      commitsRaw: [
        {
          filesChanged: 10,
          insertions: 120,
          deletions: 30,
        },
      ],
      contributionMetrics: [
        {
          agentAssisted: false,
          qualitative: {
            codeQuality: "good",
            riskLevel: "high",
            type: "feature",
          },
          quantitative: {
            filesChanged: 10,
            linesAdded: 120,
            linesDeleted: 30,
            testFilesTouched: 1,
          },
        },
      ],
      contributorProfiles: [
        {
          displayName: "Alice",
          codeQualityScore: 88,
          avgPrTimeToMergeHours: 12,
        },
      ],
      preComputedMetrics: {
        typeDistribution: { feature: 1 },
        commitsPerMonth: [{ month: "2024-01", count: 1, linesAdded: 120, linesDeleted: 30 }],
        fileChurn: [
          { path: "src/auth/login.ts", changes: 3 },
          { path: "src/auth/session.ts", changes: 2 },
        ],
      },
    } as any);

    expect(aggregate).toMatchObject({
      totalContributionsAnalyzed: 1,
      totalCommitsInHistory: 1,
      commitsWithTestsInHistory: 0,
      historyTestCommitRatio: 0,
      analyzedContributionsWithTests: 1,
      analyzedContributionTestRatio: 100,
      historyAvgFilesPerCommit: 10,
      historyAvgLinesPerCommit: 150,
      avgFilesPerAnalyzedContribution: 10,
      avgLinesPerAnalyzedContribution: 150,
      qualityDistribution: { good: 1 },
      riskDistribution: { high: 1 },
      typeDistribution: { feature: 1 },
      avgFilesPerCommit: 10,
      avgLinesPerCommit: 150,
      avgTestRatio: 100,
      avgPrTimeToMergeHours: 12,
      topContributorsByQuality: [{ username: "Alice", score: 88 }],
      topChurnAreas: [{ area: "src/auth", churnScore: 5 }],
      velocityTrend: [{ period: "2024-01", commitCount: 1, linesChanged: 150 }],
      agentAssistedPercent: 0,
    });
  });
});

describe("buildContributorSummaries", () => {
  it("prefers displayName and primaryFocus", () => {
    const summaries = buildContributorSummaries({
      projectProfile: {
        featureTimeline: [{ name: "Notifications", contributors: ["alice"] }],
      },
      keyContributionShas: ["abc123def456"],
      commitsRaw: [{ sha: "abc123def456", author: "alice", message: "feat: add notifications" }],
      contributorProfiles: [
        {
          username: "alice",
          displayName: "Alice",
          role: "core_maintainer",
          codeQualityScore: 91,
          primaryFocus: "Platform architecture",
          collaborationPattern: "lead",
          expertiseAreas: ["platform", "architecture"],
          strengths: ["architecture", "mentorship"],
          areasForImprovement: ["testing"],
          workedWith: ["bob"],
          sharedHotspots: ["mobile"],
          keyCommits: ["abc123def456"],
          activityPhases: [
            { period: "2024-01", focus: "bootstrap", primaryContributionType: "feature" },
          ],
        },
      ],
    } as any);

    expect(summaries).toEqual([
      {
        username: "Alice",
        role: "core_maintainer",
        score: 91,
        highlights: "Platform architecture",
        collaborationPattern: "lead",
        expertiseAreas: ["platform", "architecture"],
        strengths: ["architecture", "mentorship"],
        improvements: ["testing"],
        activitySummary: "2024-01",
        deliveredFeatures: ["Notifications"],
        keyCommits: ["abc123d - feat: add notifications"],
        workedWith: ["bob"],
        sharedHotspots: ["mobile"],
      },
    ]);
  });
});

describe("normalizeReport", () => {
  it("overrides LLM drift with deterministic report fields", () => {
    const now = new Date("2026-05-12T13:45:00.000Z");
    const report = normalizeReport(
      {
        title: "",
        repository: "N/A",
        generatedAt: "2025-01-01T00:00:00Z",
        analysisDurationSeconds: "bad",
        executiveSummary: "Summary",
        projectOverview: {},
        aggregateMetrics: {},
        keyFindings: [{ title: "Finding", description: "Desc", severity: "high", crossReference: "xref" }],
        recommendations: [{ action: "Act", rationale: "Why", priority: "immediate", expectedImpact: "Impact" }],
        contributorSummaries: [],
        riskHeatmap: [{ area: "Core", riskScore: 80, topContributors: [], topFindings: [] }],
      },
      {
        repoUrl: "https://github.com/acme/project",
        projectProfile: {
          name: "Project",
          purpose: "Purpose",
          techStack: ["TypeScript"],
          architecturePattern: "modular monolith",
          collaborationSummary: "Core maintainer plus focused specialists.",
          collaborationEpisodes: [
            {
              title: "Mobile handoff",
              period: "2024-01",
              summary: "Alice and Bob shared the mobile refactor",
              contributors: ["Alice", "Bob"],
              areas: ["mobile"],
            },
          ],
          keyObservations: ["Testing lagged during the refactor."],
          developmentPhases: [
            {
              name: "Refactor wave",
              period: "2024-01",
              description: "Restructured the mobile module",
              keyContributors: ["Alice"],
            },
          ],
          repoStats: { totalCommits: 1, totalContributors: 1 },
          featureTimeline: [
            {
              name: "Feature A",
              startDate: "2024-01-01T00:00:00Z",
              description: "Impact",
              contributors: ["Alice"],
            },
          ],
        },
        commitsRaw: [{ filesChanged: 1, insertions: 10, deletions: 0 }],
        keyContributionShas: [],
        contributionMetrics: [],
        contributorProfiles: [
          {
            displayName: "Alice",
            role: "core_maintainer",
            codeQualityScore: 90,
            primaryFocus: "Architecture",
            workedWith: [],
            sharedHotspots: [],
            keyCommits: [],
          },
        ],
        preComputedMetrics: {
          typeDistribution: { other: 1 },
          commitsPerMonth: [],
          fileChurn: [],
          commitsPerAuthor: [{ username: "Alice" }],
        },
      } as any,
      now
    );

    expect(report).toMatchObject({
      title: "Project Codebase Review Report",
      repository: "https://github.com/acme/project",
      generatedAt: "2026-05-12T13:45:00.000Z",
      analysisDurationSeconds: 0,
      projectOverview: {
        name: "Project",
        purpose: "Purpose",
        techStack: ["TypeScript"],
        architecturePattern: "modular monolith",
        collaborationSummary: "Core maintainer plus focused specialists.",
        collaborationEpisodes: [
          {
            title: "Mobile handoff",
            period: "2024-01",
            summary: "Alice and Bob shared the mobile refactor",
            contributors: ["Alice", "Bob"],
            areas: ["mobile"],
          },
        ],
        keyObservations: ["Testing lagged during the refactor."],
        developmentPhases: [
          {
            phase: "Refactor wave",
            period: "2024-01",
            summary: "Restructured the mobile module",
            keyContributors: ["Alice"],
          },
        ],
        timelineSummary: [
          {
            feature: "Feature A",
            period: "2024-01",
            impact: "Impact",
            keyContributors: ["Alice"],
          },
        ],
      },
      contributorSummaries: [
        {
          username: "Alice",
          role: "core_maintainer",
          score: 90,
          highlights: "Architecture",
          collaborationPattern: "unknown",
          expertiseAreas: [],
          strengths: [],
          improvements: [],
          activitySummary: "",
          deliveredFeatures: ["Feature A"],
          keyCommits: [],
          workedWith: [],
          sharedHotspots: [],
        },
      ],
      });
  });
});
