import { z } from "zod";

const NullStr = () => z.string().default("").catch("");
const NullNum = () => z.coerce.number().default(0).catch(0);
const NullStrArr = () => z.array(z.string()).default(() => []).catch(() => []);
const NullRecord = <T extends z.ZodTypeAny>(val: T) => z.record(val).default(() => ({})).catch(() => ({}));

export const RepoStatsSchema = z.object({
  totalCommits: NullNum(),
  totalContributors: NullNum(),
  totalPRs: NullNum(),
  firstCommitDate: NullStr(),
  lastCommitDate: NullStr(),
  primaryLanguage: NullStr(),
  languages: NullRecord(NullNum()),
});

export const FeatureSchema = z.object({
  name: NullStr(),
  description: NullStr(),
  startCommit: NullStr(),
  endCommit: NullStr(),
  startDate: NullStr(),
  endDate: NullStr(),
  contributors: NullStrArr(),
  impact: z.enum(["high", "medium", "low"]).default("medium").catch("medium"),
  affectedAreas: NullStrArr(),
  evidence: NullStrArr(),
});

export const CollaborationEpisodeSchema = z.object({
  title: NullStr(),
  period: NullStr(),
  summary: NullStr(),
  contributors: NullStrArr(),
  areas: NullStrArr(),
});

export const DevelopmentPhaseSchema = z.object({
  name: NullStr(),
  period: NullStr(),
  description: NullStr(),
  commitRange: z.object({ start: NullStr(), end: NullStr() }),
  keyContributors: NullStrArr(),
});

export const ProjectProfileSchema = z.object({
  name: NullStr(),
  purpose: NullStr(),
  techStack: NullStrArr(),
  architecturePattern: NullStr(),
  developmentPhases: z.array(DevelopmentPhaseSchema).nullable().default(() => []),
  featureTimeline: z.array(FeatureSchema).nullable().default(() => []),
  repoStats: RepoStatsSchema.nullable().default(() => ({} as any)),
  collaborationSummary: NullStr(),
  collaborationEpisodes: z.array(CollaborationEpisodeSchema).nullable().default(() => []),
  keyObservations: NullStrArr(),
  keyContributionShas: NullStrArr(),
});

export type ProjectProfile = z.infer<typeof ProjectProfileSchema>;
export type Feature = z.infer<typeof FeatureSchema>;
export type RepoStats = z.infer<typeof RepoStatsSchema>;
export type DevelopmentPhase = z.infer<typeof DevelopmentPhaseSchema>;
export type CollaborationEpisode = z.infer<typeof CollaborationEpisodeSchema>;
