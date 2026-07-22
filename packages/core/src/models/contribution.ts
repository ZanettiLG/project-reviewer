import { z } from "zod";

const Num0 = () => z.coerce.number().default(0).catch(0);
const Str0 = () => z.string().default("").catch("");

export const QuantitativeMetricsSchema = z.object({
  filesChanged: Num0(),
  linesAdded: Num0(),
  linesDeleted: Num0(),
  lineRatio: Num0(),
  testFilesTouched: Num0(),
  testLinesAdded: Num0(),
  testLinesDeleted: Num0(),
  configFilesTouched: Num0(),
  ciFilesTouched: Num0(),
  binaryFilesTouched: Num0(),
  churnScore: Num0(),
  complexityDelta: Num0(),
}).default({} as any).catch({} as any);

export const QualitativeAssessmentSchema = z.object({
  type: z.enum(["feature", "fix", "refactor", "docs", "test", "perf", "security", "chore", "revert", "other"]).default("other"),
  codeQuality: z.enum(["excellent", "good", "adequate", "poor", "unknown"]).default("unknown"),
  testingQuality: z.enum(["well_tested", "adequate", "insufficient", "none", "unknown"]).default("unknown"),
  riskLevel: z.enum(["low", "medium", "high", "critical", "unknown"]).default("unknown"),
  architecturalImpact: z.enum(["none", "minor", "moderate", "major", "unknown"]).default("unknown"),
  securityImplications: z.enum(["none", "low", "medium", "high", "unknown"]).default("unknown"),
  breakingChange: z.boolean().default(false),
  reviewNotes: Str0(),
}).default({} as any).catch({} as any);

export const ContributionMetricSchema = z.object({
  commitSha: Str0(),
  author: Str0(),
  date: Str0(),
  message: Str0(),
  prNumber: z.coerce.number().nullable().default(null).catch(null),

  quantitative: QuantitativeMetricsSchema.default({} as any).catch({} as any),
  qualitative: QualitativeAssessmentSchema.default({} as any).catch({} as any),

  agentAssisted: z.boolean().default(false),
  agentName: Str0(),
}).default({} as any).catch({} as any);

export type ContributionMetric = z.infer<typeof ContributionMetricSchema>;
export type QuantitativeMetrics = z.infer<typeof QuantitativeMetricsSchema>;
export type QualitativeAssessment = z.infer<typeof QualitativeAssessmentSchema>;
