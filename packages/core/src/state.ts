import { StateSchema, ReducedValue } from "@langchain/langgraph";
import { z } from "zod";

// ── Sub-schemas (runtime validation only, used in collection code) ──

export const CommitDataSchema = z.object({
  sha: z.string(),
  author: z.string(),
  email: z.string().optional(),
  date: z.string(),
  message: z.string(),
  filesChanged: z.number(),
  insertions: z.number(),
  deletions: z.number(),
  fileList: z.array(z.string()).default(() => []),
  diff: z.string().default(""),
  isMerge: z.boolean().default(false),
  parents: z.array(z.string()).default(() => []),
});

export const ReviewDataSchema = z.object({
  reviewer: z.string(),
  state: z.enum(["approved", "changes_requested", "commented", "dismissed", "pending"]).default("commented"),
  submittedAt: z.string().default(""),
});

export const PRDataSchema = z.object({
  number: z.number(),
  title: z.string(),
  author: z.string(),
  state: z.string(),
  createdAt: z.string(),
  mergedAt: z.string().nullable(),
  labels: z.array(z.string()).default(() => []),
  commits: z.array(z.string()).default(() => []),
  reviews: z.array(ReviewDataSchema).default(() => []),
  comments: z.array(z.unknown()).default(() => []),
  reviewers: z.array(z.string()).default(() => []),
  reviewStates: z.array(z.string()).default(() => []),
});

export const IssueDataSchema = z.object({
  number: z.number(),
  title: z.string(),
  author: z.string(),
  state: z.string(),
  labels: z.array(z.string()).default(() => []),
  createdAt: z.string(),
  closedAt: z.string().nullable(),
  comments: z.array(z.unknown()).default(() => []),
});

export const AuthorIdentitySchema = z.object({
  canonicalUsername: z.string(),
  aliases: z.array(z.string()).default(() => []),
  emails: z.array(z.string()).default(() => []),
  githubLogins: z.array(z.string()).default(() => []),
  firstCommitDate: z.string().default(""),
  lastCommitDate: z.string().default(""),
});

export const LinkedDataSchema = z.object({
  commitToPR: z.record(z.number()).default(() => ({})),
  prToIssue: z.record(z.number()).default(() => ({})),
  commitToRelease: z.record(z.string()).default(() => ({})),
  authorToUsername: z.record(z.string()).default(() => ({})),
  authorIdentityMap: z.record(AuthorIdentitySchema).default(() => ({})),
});

export const PreComputedMetricsSchema = z.object({
  commitsPerMonth: z.array(z.object({
    month: z.string(), count: z.number(), linesAdded: z.number(), linesDeleted: z.number(),
  })).default(() => []),
  commitsPerAuthor: z.array(z.object({
    username: z.string(), commits: z.number(), linesAdded: z.number(), linesDeleted: z.number(),
    files: z.array(z.string()),
  })).default(() => []),
  fileChurn: z.array(z.object({
    path: z.string(), changes: z.number(), authors: z.array(z.string()), lastTouched: z.string(),
  })).default(() => []),
  typeDistribution: z.record(z.number()).default(() => ({})),
});

export const AgentTraceSchema = z.object({
  agent: z.enum(["opencode", "claude-code", "aider", "copilot", "unknown"]),
  sessionId: z.string(),
  timestamp: z.string(),
  taskDescription: z.string().optional(),
  filesEdited: z.array(z.string()).default(() => []),
  toolCalls: z.array(z.object({ tool: z.string(), count: z.number() })).default(() => []),
  errors: z.number().default(0),
  humanInterventions: z.number().default(0),
  linkedCommitSha: z.string().nullable().default(null),
});

// ── Schemas de partição temporal ──

export const TimeBlockSchema = z.object({
  id: z.string(),
  label: z.string(),
  type: z.enum(["tag", "temporal", "volume"]).default("temporal"),
  dateRange: z.object({ start: z.string(), end: z.string() }),
  confidence: z.enum(["high", "medium", "low"]).default("medium"),
  stats: z.object({
    totalCommits: z.number(),
    totalAuthors: z.number(),
    totalFiles: z.number(),
    linesAdded: z.number(),
    linesDeleted: z.number(),
  }),
});

export const CollaboratorPhaseSchema = z.object({
  id: z.string(),
  label: z.string(),
  period: z.string(),
  dateRange: z.object({ start: z.string(), end: z.string() }),
  commitCount: z.number(),
  primaryContributionType: z.enum(["feature", "fix", "refactor", "review", "docs"]).default("feature"),
  primaryAreas: z.array(z.string()).default(() => []),
  intensity: z.enum(["high", "medium", "low"]).default("medium"),
  confidence: z.enum(["high", "medium", "low"]).default("medium"),
});

export const CollaboratorTimelineSchema = z.object({
  canonicalUsername: z.string(),
  displayName: z.string(),
  emails: z.array(z.string()).default(() => []),
  githubLogins: z.array(z.string()).default(() => []),
  firstCommitDate: z.string(),
  lastCommitDate: z.string(),
  totalActiveDays: z.number(),
  totalActiveMonths: z.number(),
  commitsByBlock: z.array(z.object({
    blockId: z.string(),
    commitCount: z.number(),
    linesAdded: z.number(),
    linesDeleted: z.number(),
    filesTouched: z.number(),
    primaryAreas: z.array(z.string()).default(() => []),
    typeDistribution: z.record(z.number()).default(() => ({})),
  })).default(() => []),
  activityPhases: z.array(CollaboratorPhaseSchema).default(() => []),
  areaTimeline: z.array(z.object({
    area: z.string(),
    firstTouched: z.string(),
    lastTouched: z.string(),
    totalCommits: z.number(),
  })).default(() => []),
  intensity: z.object({
    peakMonth: z.object({ month: z.string(), commits: z.number() }),
    avgCommitsPerActiveMonth: z.number(),
    consistencyScore: z.number(),
  }),
  confidence: z.enum(["high", "medium", "low"]).default("medium"),
});

// ── Interface da State (utilizada como tipo genérico do grafo) ──

export interface ReviewerState {
  repoUrl: string;
  targetBranch: string;

  repoPath: string;
  commitsRaw: typeof CommitDataSchema._type[];
  prsRaw: typeof PRDataSchema._type[];
  issuesRaw: typeof IssueDataSchema._type[];
  configs: Record<string, unknown>;
  readmeContent: string;
  projectStructure: Record<string, unknown>;

  linkedData: typeof LinkedDataSchema._type;
  preComputedMetrics: typeof PreComputedMetricsSchema._type;
  agentTraces: typeof AgentTraceSchema._type[];

  timeBlocks: typeof TimeBlockSchema._type[];
  collaboratorTimelines: Record<string, typeof CollaboratorTimelineSchema._type>;

  architectureMetrics: Record<string, unknown>;
  securityFindings: Record<string, unknown>[];

  areaOwnership: Record<string, unknown>[];
  handoffs: Record<string, unknown>[];
  collaborationMetrics: Record<string, unknown>;

  projectProfile: Record<string, unknown>;
  featureTimeline: Record<string, unknown>[];
  contributorsOfInterest: string[];
  keyContributionShas: string[];

  contributorProfiles: Record<string, unknown>[];

  preparedContributions: Record<string, unknown>[];
  contributionMetrics: Record<string, unknown>[];

  finalReportMd: string;
  finalReportJson: Record<string, unknown>;

  currentStage: string;
  errors: string[];
  progress: number;
}

// ── StateSchema do LangGraph (runtime) ──

export const ReviewerStateSchema = new StateSchema({
  repoUrl: z.string() as any,
  targetBranch: z.string().default("main") as any,

  repoPath: z.string().default("") as any,
  commitsRaw: z.array(CommitDataSchema).default(() => []) as any,
  prsRaw: z.array(PRDataSchema).default(() => []) as any,
  issuesRaw: z.array(IssueDataSchema).default(() => []) as any,
  configs: z.record(z.unknown()).default(() => ({})) as any,
  readmeContent: z.string().default("") as any,
  projectStructure: z.record(z.unknown()).default(() => ({})) as any,

  linkedData: LinkedDataSchema.default(() => ({} as any)) as any,
  preComputedMetrics: PreComputedMetricsSchema.default(() => ({} as any)) as any,
  agentTraces: z.array(AgentTraceSchema).default(() => []) as any,

  timeBlocks: z.array(TimeBlockSchema).default(() => []) as any,
  collaboratorTimelines: z.record(CollaboratorTimelineSchema).default(() => ({})) as any,

  architectureMetrics: z.record(z.unknown()).default(() => ({})) as any,
  securityFindings: z.array(z.record(z.unknown())).default(() => []) as any,

  areaOwnership: z.array(z.record(z.unknown())).default(() => []) as any,
  handoffs: z.array(z.record(z.unknown())).default(() => []) as any,
  collaborationMetrics: z.record(z.unknown()).default(() => ({})) as any,

  projectProfile: z.record(z.unknown()).default(() => ({})) as any,
  featureTimeline: z.array(z.record(z.unknown())).default(() => []) as any,
  contributorsOfInterest: z.array(z.string()).default(() => []) as any,
  keyContributionShas: z.array(z.string()).default(() => []) as any,

  contributorProfiles: new ReducedValue(
    z.array(z.record(z.unknown())).default(() => []) as any,
    { reducer: (curr: any, upd: any) => curr.concat(upd) }
  ) as any,

  preparedContributions: z.array(z.record(z.unknown())).default(() => []) as any,

  contributionMetrics: new ReducedValue(
    z.array(z.record(z.unknown())).default(() => []) as any,
    { reducer: (curr: any, upd: any) => curr.concat(upd) }
  ) as any,

  finalReportMd: z.string().default("") as any,
  finalReportJson: z.record(z.unknown()).default(() => ({})) as any,

  currentStage: z.string().default("") as any,
  errors: new ReducedValue(
    z.array(z.string()).default(() => []) as any,
    { reducer: (curr: any, upd: any) => curr.concat(upd) }
  ) as any,
  progress: z.number().default(0) as any,
});
