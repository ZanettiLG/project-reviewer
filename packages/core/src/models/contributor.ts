import { z } from "zod";

const Num = () => z.coerce.number().default(0).catch(0);

export const ActivityPhaseSchema = z.object({
  period: z.string().default("").catch(""),
  focus: z.string().default("").catch(""),
  commitCount: Num(),
  primaryContributionType: z
    .enum(["feature", "fix", "refactor", "review", "docs"])
    .default("feature"),
});

export const ContributorProfileSchema = z.object({
  username: z.string().default("").catch(""),
  displayName: z.string().default("").catch(""),
  role: z
    .enum(["core_maintainer", "frequent_contributor", "occasional_contributor", "newcomer"])
    .default("occasional_contributor"),
  joinDate: z.string().default("").catch(""),
  lastActiveDate: z.string().default("").catch(""),
  totalCommits: Num(),
  totalPRs: Num(),
  totalReviews: Num(),
  linesAdded: Num(),
  linesDeleted: Num(),

  expertiseAreas: z.array(z.string()).default(() => []).catch(() => []),
  primaryFocus: z.string().default("").catch(""),
  contributionTypes: z.record(Num()).default(() => ({})).catch(() => ({})),
  collaborationPattern: z
    .enum(["solo", "pair", "reviewer", "lead", "insufficient_evidence"])
    .default("insufficient_evidence"),

  activityPhases: z.array(ActivityPhaseSchema).default(() => []).catch(() => []),

  codeQualityScore: Num(),
  avgCommitSize: Num(),
  testFileRatio: Num(),
  avgPrTimeToMergeHours: Num(),
  conventionalCommitRatio: Num(),

  agentAssistedPercent: Num(),
  preferredAgent: z.string().default("").catch(""),

  strengths: z.array(z.string()).default(() => []).catch(() => []),
  areasForImprovement: z.array(z.string()).default(() => []).catch(() => []),
  workedWith: z.array(z.string()).default(() => []).catch(() => []),
  sharedHotspots: z.array(z.string()).default(() => []).catch(() => []),
  keyCommits: z.array(z.string()).default(() => []).catch(() => []),
});

export type ContributorProfile = z.infer<typeof ContributorProfileSchema>;
