import type { GraphNode } from "@langchain/langgraph";
import { ReviewerStateSchema } from "@reviewer/core";
import { config } from "@reviewer/core";
import { ProjectProfileSchema } from "@reviewer/core";
import { invokeStructured } from "./shared.js";
import { PROJECT_PROMPT } from "../prompts/project.js";
import { selectForDeepAnalysis } from "../collection/classifier.js";
import { chunkArray, limitArray, limitString } from "../limits.js";

const CONTEXT_BATCH_SIZE = 50;
const REPRESENTATIVE_ITEMS_PER_BATCH = 5;
const README_BATCH_CHARS = 2000;
const README_PREVIEW_CHARS = 320;

type RankedContributionCandidate = {
  sha: string;
  author: string;
  date: string;
  message: string;
  filesChanged: number;
  insertions: number;
  deletions: number;
  topFiles: string[];
};

export function buildRankedContributionCandidates(
  state: typeof ReviewerStateSchema.State
): RankedContributionCandidate[] {
  return selectForDeepAnalysis(
    state.commitsRaw ?? [],
    config.pipeline.stage1.maxKeyContributions,
    0
  )
    .map((sha) => (state.commitsRaw ?? []).find((commit: any) => commit.sha === sha))
    .filter(Boolean)
    .map((commit: any) => ({
      sha: commit.sha,
      author: commit.author,
      date: commit.date,
      message: commit.message,
      filesChanged: commit.filesChanged,
      insertions: commit.insertions,
      deletions: commit.deletions,
      topFiles: limitArray(commit.fileList ?? [], config.preMetrics.ownershipTopFiles),
    }));
}

function summarizeReadmeSections(readme: string) {
  const paragraphs = readme
    .split(/\n\s*\n/)
    .map((paragraph) => paragraph.trim())
    .filter(Boolean);

  if (paragraphs.length === 0) return [];

  const sections: string[] = [];
  let current = "";
  for (const paragraph of paragraphs) {
    const next = current ? `${current}\n\n${paragraph}` : paragraph;
    if (current && next.length > README_BATCH_CHARS) {
      sections.push(current);
      current = paragraph;
      continue;
    }
    current = next;
  }
  if (current) sections.push(current);

  return sections.map((section, index) => ({
    section: index + 1,
    length: section.length,
    heading: section.split("\n").find((line) => line.trim().startsWith("#")) ?? "",
    preview: limitString(section, README_PREVIEW_CHARS),
  }));
}

function summarizeAuthorBatches(authors: any[]) {
  return chunkArray(authors, CONTEXT_BATCH_SIZE).map((batch, index) => ({
    batch: index + 1,
    contributors: batch.length,
    totalCommits: batch.reduce((sum, author: any) => sum + (author.commits ?? 0), 0),
    topAuthors: limitArray(batch, REPRESENTATIVE_ITEMS_PER_BATCH).map((author: any) => ({
      username: author.username,
      commits: author.commits,
      linesChanged: (author.linesAdded ?? 0) + (author.linesDeleted ?? 0),
    })),
  }));
}

function summarizeChurnBatches(fileChurn: any[]) {
  return chunkArray(fileChurn, CONTEXT_BATCH_SIZE).map((batch, index) => ({
    batch: index + 1,
    files: batch.length,
    totalChanges: batch.reduce((sum, file: any) => sum + (file.changes ?? 0), 0),
    representativeFiles: limitArray(batch, REPRESENTATIVE_ITEMS_PER_BATCH).map((file: any) => ({
      path: file.path,
      changes: file.changes,
      authors: file.authors,
    })),
  }));
}

function summarizeCandidateBatches(candidates: RankedContributionCandidate[]) {
  return chunkArray(candidates, CONTEXT_BATCH_SIZE).map((batch, index) => {
    const authors: Record<string, number> = {};
    for (const candidate of batch) {
      authors[candidate.author] = (authors[candidate.author] ?? 0) + 1;
    }

    return {
      batch: index + 1,
      candidates: batch.length,
      totalFilesChanged: batch.reduce((sum, candidate) => sum + (candidate.filesChanged ?? 0), 0),
      totalLinesChanged: batch.reduce((sum, candidate) => sum + (candidate.insertions ?? 0) + (candidate.deletions ?? 0), 0),
      topAuthors: limitArray(
        Object.entries(authors)
          .sort((a, b) => b[1] - a[1])
          .map(([author, commits]) => ({ author, commits })),
        REPRESENTATIVE_ITEMS_PER_BATCH
      ),
      representativeCandidates: limitArray(batch, REPRESENTATIVE_ITEMS_PER_BATCH).map((candidate) => ({
        sha: candidate.sha,
        author: candidate.author,
        date: candidate.date,
        message: candidate.message,
        filesChanged: candidate.filesChanged,
        linesChanged: (candidate.insertions ?? 0) + (candidate.deletions ?? 0),
        topFiles: candidate.topFiles,
      })),
    };
  });
}

export function resolveKeyContributionShas(
  rawSelection: unknown,
  candidates: RankedContributionCandidate[]
): string[] {
  const candidateShas = candidates.map((candidate) => candidate.sha);
  if (candidateShas.length === 0) return [];

  const selected = Array.isArray(rawSelection) ? rawSelection : [];
  const resolved: string[] = [];

  for (const item of selected) {
    if (typeof item !== "string") continue;
    const needle = item.trim();
    if (!needle) continue;

    const match = candidateShas.find(
      (sha) => sha === needle || sha.startsWith(needle) || needle.startsWith(sha)
    );

    if (match && !resolved.includes(match)) {
      resolved.push(match);
    }
  }

  if (resolved.length > 0) {
    return limitArray(resolved, config.pipeline.stage1.maxKeyContributions);
  }

  return limitArray(candidateShas, config.pipeline.stage1.maxKeyContributions);
}

function buildProjectContext(state: typeof ReviewerStateSchema.State): string {
  const pp = state.preComputedMetrics;
  const rankedContributionCandidates = buildRankedContributionCandidates(state);
  const readmeSections = summarizeReadmeSections(state.readmeContent ?? "");
  const arch = (state as any).architectureMetrics ?? {};
  const collab = (state as any).collaborationMetrics ?? {};
  const ownership = (state as any).areaOwnership ?? [];
  const timeBlocks = (state as any).timeBlocks ?? [];

  return [
    `## Repository: ${state.repoUrl}`,
    `## Branch: ${state.targetBranch}`,
    ``,
    `### README Section Summaries`,
    `${JSON.stringify(readmeSections)}`,
    ``,
    `### Configuration`,
    `Build system: ${(state.configs as any)?.buildSystem ?? "unknown"}`,
    `Linters: ${((state.configs as any)?.linters ?? []).join(", ")}`,
    ``,
    `### Commit Time-Series (monthly)`,
    `${JSON.stringify(pp?.commitsPerMonth ?? [])}`,
    ``,
    `### Time Blocks (history partitioned)`,
    `${JSON.stringify(timeBlocks.map((b: any) => ({ id: b.id, label: b.label, dateRange: b.dateRange, stats: b.stats })))}`,
    ``,
    `### Contributor Batches`,
    `${JSON.stringify(summarizeAuthorBatches(pp?.commitsPerAuthor ?? []))}`,
    ``,
    `### PR Activity per Contributor`,
    `${JSON.stringify(limitArray(pp?.prsPerAuthor ?? [], 20))}`,
    ``,
    `### Commit Type Distribution`,
    `${JSON.stringify(pp?.typeDistribution ?? {})}`,
    ``,
    `### Churn File Batches`,
    `${JSON.stringify(summarizeChurnBatches(pp?.fileChurn ?? []))}`,
    ``,
    `### Architecture`,
    `Pattern: ${arch.architecturePattern ?? "unknown"}`,
    `Coupling score: ${arch.couplingScore ?? "—"}`,
    `Module count: ${arch.moduleCount ?? "—"}`,
    `Test ratio: ${arch.testRatio ?? "—"}%`,
    `Layer violations: ${arch.layerViolations ?? 0}`,
    ``,
    `### Collaboration`,
    `Total contributors: ${collab.totalContributors ?? "—"}`,
    `Bus factor (critical areas): ${collab.busFactorAreas ?? "—"}`,
    `Handoffs detected: ${collab.handoffCount ?? 0}`,
    `Solo contributor ratio: ${(collab.soloContributorRatio ?? 0) * 100}%`,
    ``,
    `### Area Ownership (Bus Factor)`,
    `${JSON.stringify(ownership.map((o: any) => ({ area: o.area, busFactor: o.busFactor, riskLevel: o.riskLevel, topAuthor: o.topContributors?.[0]?.author })))}`,
    ``,
    `### Ranked Key Contribution Candidate Batches`,
    `${JSON.stringify(summarizeCandidateBatches(rankedContributionCandidates))}`,
    ``,
    `### Observations`,
    `Total commits: ${state.commitsRaw?.length ?? 0}`,
    `Total contributors: ${pp?.commitsPerAuthor?.length ?? 0}`,
    `Total PRs: ${state.prsRaw?.length ?? 0}`,
  ].join("\n");
}

export const analyzeProject: GraphNode<typeof ReviewerStateSchema.State> = async (state) => {
  const rankedContributionCandidates = buildRankedContributionCandidates(state);
  const context = buildProjectContext(state);
  const profile = await invokeStructured(ProjectProfileSchema, [
    { role: "system", content: PROJECT_PROMPT },
    { role: "user", content: context },
  ]) as any;

  return {
    projectProfile: profile,
    featureTimeline: profile.featureTimeline ?? [],
    contributorsOfInterest: (state.preComputedMetrics?.commitsPerAuthor ?? []).map((a: any) => a.username),
    keyContributionShas: resolveKeyContributionShas(
      profile.keyContributionShas,
      rankedContributionCandidates
    ),
    progress: 0.3,
  };
};
