import type { GraphNode } from "@langchain/langgraph";
import { ReviewerStateSchema } from "@reviewer/core";
import { ProjectProfileSchema } from "@reviewer/core";
import { config } from "@reviewer/core";
import { invokeStructured } from "./shared.js";
import { PROJECT_HISTORY_PROMPT } from "../prompts/project-history.js";
import { limitArray } from "../limits.js";

type GraphState = typeof ReviewerStateSchema.State;

function joinSectionsWithinLimit(sections: string[], maxChars: number): string {
  if (!Number.isFinite(maxChars) || maxChars <= 0) return sections.join("\n");

  const kept: string[] = [];
  let length = 0;
  for (const section of sections) {
    const separator = kept.length > 0 ? 1 : 0;
    if (length + section.length + separator > maxChars) break;
    kept.push(section);
    length += section.length + separator;
  }

  return kept.join("\n");
}

function countBy(values: Array<string | null | undefined>): Record<string, number> {
  const buckets: Record<string, number> = {};
  for (const value of values) {
    const key = typeof value === "string" && value.trim() ? value : "unknown";
    buckets[key] = (buckets[key] ?? 0) + 1;
  }
  return buckets;
}

function pickString(nextValue: unknown, fallback: unknown): string {
  if (typeof nextValue === "string" && nextValue.trim()) return nextValue.trim();
  if (typeof fallback === "string" && fallback.trim()) return fallback.trim();
  return "";
}

function pickArray<T>(nextValue: unknown, fallback: unknown): T[] {
  if (Array.isArray(nextValue) && nextValue.length > 0) return nextValue as T[];
  if (Array.isArray(fallback) && fallback.length > 0) return fallback as T[];
  return [];
}

function mergeRepoStats(existing: any = {}, update: any = {}) {
  const merged = { ...existing, ...update };
  return {
    ...merged,
    totalCommits: Number(update?.totalCommits) > 0 ? Number(update.totalCommits) : Number(existing?.totalCommits ?? 0),
    totalContributors: Number(update?.totalContributors) > 0 ? Number(update.totalContributors) : Number(existing?.totalContributors ?? 0),
    totalPRs: Number(update?.totalPRs) > 0 ? Number(update.totalPRs) : Number(existing?.totalPRs ?? 0),
    firstCommitDate: pickString(update?.firstCommitDate, existing?.firstCommitDate),
    lastCommitDate: pickString(update?.lastCommitDate, existing?.lastCommitDate),
    primaryLanguage: pickString(update?.primaryLanguage, existing?.primaryLanguage),
    languages: Object.keys(update?.languages ?? {}).length > 0 ? update.languages : (existing?.languages ?? {}),
  };
}

export function mergeProjectProfiles(existing: any = {}, update: any = {}) {
  return {
    ...existing,
    ...update,
    name: pickString(update?.name, existing?.name),
    purpose: pickString(update?.purpose, existing?.purpose),
    techStack: pickArray<string>(update?.techStack, existing?.techStack),
    architecturePattern: pickString(update?.architecturePattern, existing?.architecturePattern),
    developmentPhases: pickArray<any>(update?.developmentPhases, existing?.developmentPhases),
    featureTimeline: pickArray<any>(update?.featureTimeline, existing?.featureTimeline),
    repoStats: mergeRepoStats(existing?.repoStats, update?.repoStats),
    collaborationSummary: pickString(update?.collaborationSummary, existing?.collaborationSummary),
    collaborationEpisodes: pickArray<any>(update?.collaborationEpisodes, existing?.collaborationEpisodes),
    keyObservations: pickArray<string>(update?.keyObservations, existing?.keyObservations),
    contributorsOfInterest: pickArray<string>(existing?.contributorsOfInterest, update?.contributorsOfInterest),
    keyContributionShas: pickArray<string>(existing?.keyContributionShas, update?.keyContributionShas),
  };
}

function summarizeContributorProfiles(profiles: any[]) {
  return limitArray(
    [...profiles]
    .sort((a: any, b: any) => (b.totalCommits ?? 0) - (a.totalCommits ?? 0))
    .map((profile: any) => ({
      username: profile.displayName || profile.username || "unknown",
      role: profile.role || "unknown",
      totalCommits: profile.totalCommits ?? 0,
      totalPRs: profile.totalPRs ?? 0,
      primaryFocus: profile.primaryFocus || "",
      expertiseAreas: limitArray(profile.expertiseAreas ?? [], 4),
      collaborationPattern: profile.collaborationPattern || "unknown",
      activityPhases: limitArray(profile.activityPhases ?? [], config.pipeline.stage2.maxActivityPhases || 3),
      strengths: limitArray(profile.strengths ?? [], 2),
      areasForImprovement: limitArray(profile.areasForImprovement ?? [], 2),
      workedWith: limitArray(profile.workedWith ?? [], 4),
      sharedHotspots: limitArray(profile.sharedHotspots ?? [], 4),
      keyCommits: limitArray(profile.keyCommits ?? [], 3),
    })),
    config.pipeline.stage1.maxProjectHistoryProfiles
  );
}

function summarizeKeyContributions(state: GraphState) {
  const commitsBySha = new Map((state.commitsRaw ?? []).map((commit: any) => [commit.sha, commit]));
  return limitArray<string>((state.keyContributionShas ?? []) as string[], config.pipeline.stage1.maxProjectHistoryKeyContributions)
    .map((sha: string) => commitsBySha.get(sha))
    .filter(Boolean)
    .map((commit: any) => ({
      sha: commit.sha,
      author: commit.author,
      date: commit.date,
      message: commit.message,
      filesChanged: commit.filesChanged ?? 0,
      linesChanged: (commit.insertions ?? 0) + (commit.deletions ?? 0),
      topFiles: limitArray(commit.fileList ?? [], 5),
    }));
}

function buildProjectHistoryContext(state: GraphState): string {
  const project = state.projectProfile as any;
  const profiles = summarizeContributorProfiles(state.contributorProfiles ?? []);
  const pre = state.preComputedMetrics as any;
  const roleDistribution = countBy(profiles.map((profile: any) => profile.role));
  const collaborationDistribution = countBy(
    (state.contributorProfiles ?? []).map((profile: any) => profile.collaborationPattern)
  );
  const expertiseDistribution = countBy(
    profiles.flatMap((profile: any) => profile.expertiseAreas ?? [])
  );

  const sections = [
    `## Baseline Project Summary`,
    `Name: ${project?.name ?? "unknown"}`,
    `Purpose: ${project?.purpose ?? ""}`,
    `Stack: ${(project?.techStack ?? []).join(", ")}`,
    `Architecture: ${project?.architecturePattern ?? ""}`,
    `Contributors selected for profiling: ${(project?.contributorsOfInterest ?? []).join(", ")}`,
    `Key contribution SHAs selected: ${(state.keyContributionShas ?? []).join(", ")}`,
    ``,
    `### Velocity Signals`,
    `${JSON.stringify(pre?.commitsPerMonth ?? [])}`,
    ``,
    `### Commit Type Distribution`,
    `${JSON.stringify(pre?.typeDistribution ?? {})}`,
    ``,
    `### Top Churn Files`,
    `${JSON.stringify(limitArray(pre?.fileChurn ?? [], config.pipeline.stage1.maxProjectHistoryChurnFiles))}`,
    ``,
    `### Contributor Profiles`,
    `${JSON.stringify(profiles)}`,
    ``,
    `### Group Dynamics`,
    `${JSON.stringify({
      roleDistribution,
      collaborationDistribution,
      expertiseDistribution,
    })}`,
    ``,
    `### Key Contributions`,
    `${JSON.stringify(summarizeKeyContributions(state))}`,
  ];

  return joinSectionsWithinLimit(sections, config.pipeline.stage1.maxProjectHistoryContextChars);
}

export const analyzeProjectHistory: GraphNode<GraphState> = async (state) => {
  const context = buildProjectHistoryContext(state);
  const profile = await invokeStructured(ProjectProfileSchema, [
    { role: "system", content: PROJECT_HISTORY_PROMPT },
    { role: "user", content: context },
  ]) as any;

  const mergedProfile = mergeProjectProfiles(state.projectProfile ?? {}, profile);
  return {
    projectProfile: mergedProfile,
    featureTimeline: mergedProfile.featureTimeline ?? [],
    progress: 0.45,
  };
};
