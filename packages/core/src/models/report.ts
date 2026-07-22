import { z } from "zod";

const Num0 = () => z.coerce.number().default(0).catch(0);
const Str0 = () => z.string().default("").catch("");
const StrArr0 = () => z.array(z.string()).default(() => []).catch(() => []);
const ObjArr0 = <T extends z.ZodRawShape>(shape: T) =>
  z.array(z.object(shape)).default(() => []).catch(() => []);

export const FindingSchema = z.object({
  severity: z.enum(["critical", "high", "medium", "low", "info"]).default("info"),
  confidence: z.enum(["high", "medium", "low"]).default("medium"),
  category: z.enum([
    "code_quality", "security", "testing", "architecture",
    "collaboration", "velocity", "technical_debt",
  ]).default("code_quality"),
  title: Str0(),
  description: Str0(),
  crossReference: Str0(),
  evidence: StrArr0(),
});

export const RecommendationSchema = z.object({
  priority: z.enum(["immediate", "short_term", "long_term"]).default("short_term"),
  confidence: z.enum(["high", "medium", "low"]).default("medium"),
  category: Str0(),
  action: Str0(),
  rationale: Str0(),
  expectedImpact: Str0(),
});

export const AggregateMetricsSchema = z.object({
  totalContributionsAnalyzed: Num0(),
  qualityDistribution: z.record(Num0()).default(() => ({})).catch(() => ({})),
  riskDistribution: z.record(Num0()).default(() => ({})).catch(() => ({})),
  typeDistribution: z.record(Num0()).default(() => ({})).catch(() => ({})),
  avgFilesPerCommit: Num0(),
  avgLinesPerCommit: Num0(),
  avgTestRatio: Num0(),
  totalCommitsInHistory: Num0(),
  commitsWithTestsInHistory: Num0(),
  historyTestCommitRatio: Num0(),
  analyzedContributionsWithTests: Num0(),
  analyzedContributionTestRatio: Num0(),
  historyAvgFilesPerCommit: Num0(),
  historyAvgLinesPerCommit: Num0(),
  avgFilesPerAnalyzedContribution: Num0(),
  avgLinesPerAnalyzedContribution: Num0(),
  avgPrTimeToMergeHours: Num0(),
  topContributorsByQuality: ObjArr0({ username: Str0(), score: Num0() }),
  topChurnAreas: ObjArr0({ area: Str0(), churnScore: Num0() }),
  velocityTrend: ObjArr0({ period: Str0(), commitCount: Num0(), linesChanged: Num0() }),
  agentAssistedPercent: Num0(),
});

export const ReportSchema = z.object({
  title: Str0(),
  repository: Str0(),
  generatedAt: Str0(),
  analysisDurationSeconds: Num0(),

  executiveSummary: Str0(),

  projectOverview: z.object({
    name: Str0(),
    purpose: Str0(),
    techStack: StrArr0(),
    architecturePattern: Str0(),
    repoStats: z.record(z.unknown()).default(() => ({})),
    collaborationSummary: Str0(),
    collaborationEpisodes: ObjArr0({
      title: Str0(),
      period: Str0(),
      summary: Str0(),
      contributors: StrArr0(),
      areas: StrArr0(),
    }),
    keyObservations: StrArr0(),
    developmentPhases: ObjArr0({
      phase: Str0(),
      period: Str0(),
      summary: Str0(),
      keyContributors: StrArr0(),
    }),
    timelineSummary: ObjArr0({
      feature: Str0(),
      period: Str0(),
      impact: Str0(),
      keyContributors: StrArr0(),
    }),
  }).default({} as any).catch({} as any),

  aggregateMetrics: AggregateMetricsSchema.default({} as any).catch({} as any),

  keyFindings: z.array(FindingSchema).default(() => []).catch(() => []),
  recommendations: z.array(RecommendationSchema).default(() => []).catch(() => []),

  projectScorecard: z.object({
    overall: Num0(),
    confidence: z.enum(["high", "medium", "low"]).default("medium"),
    dimensions: z.object({
      technical_quality: Num0(),
      testing_reliability: Num0(),
      security_robustness: Num0(),
      architecture: Num0(),
      development_flow: Num0(),
      collaboration: Num0(),
    }),
    dimensionDetails: z.record(z.object({
      score: Num0(),
      label: Str0(),
      classification: z.enum(["green", "yellow", "orange", "red"]),
      confidence: z.enum(["high", "medium", "low"]).default("medium"),
    })).default(() => ({})).catch(() => ({})),
    methodology: Str0(),
  }).default({} as any).catch({} as any),

  contributorSummaries: ObjArr0({
    username: Str0(),
    role: Str0(),
    score: Num0(),
    highlights: Str0(),
    collaborationPattern: Str0(),
    expertiseAreas: StrArr0(),
    strengths: StrArr0(),
    improvements: StrArr0(),
    activitySummary: Str0(),
    deliveredFeatures: StrArr0(),
    keyCommits: StrArr0(),
    workedWith: StrArr0(),
    sharedHotspots: StrArr0(),
    timelineConfidence: z.enum(["high", "medium", "low"]).default("medium"),
    scorecard: z.object({
      overall: Num0(),
      confidence: z.enum(["high", "medium", "low"]).default("medium"),
      dimensions: z.object({
        code_quality: Num0(),
        consistency: Num0(),
        breadth_depth: Num0(),
        collaboration: Num0(),
        longevity: Num0(),
        test_awareness: Num0(),
      }),
    }).default({} as any).catch({} as any),
  }),

  riskHeatmap: ObjArr0({
    area: Str0(),
    riskScore: Num0(),
    confidence: z.enum(["high", "medium", "low"]).default("medium"),
    topContributors: StrArr0(),
    topFindings: StrArr0(),
  }),
});

export type Report = z.infer<typeof ReportSchema>;
export type Finding = z.infer<typeof FindingSchema>;
export type Recommendation = z.infer<typeof RecommendationSchema>;
export type AggregateMetrics = z.infer<typeof AggregateMetricsSchema>;
