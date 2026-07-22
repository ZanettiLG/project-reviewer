import type { GraphNode } from "@langchain/langgraph";
import { ReviewerStateSchema } from "@reviewer/core";
import { config } from "@reviewer/core";
import { ContributorProfileSchema } from "@reviewer/core";
import { invokeStructured } from "./shared.js";
import { CONTRIBUTOR_PROMPT } from "../prompts/contributor.js";
import { chunkArray, limitArray, limitArrayFromEnd } from "../limits.js";
import { bucketArea } from "../path-utils.js";

const CONTRIBUTOR_BATCH_SIZE = 50;
const CONTRIBUTOR_REPRESENTATIVE_ITEMS = 5;

function summarizeFileBatches(files: string[]) {
  return chunkArray(files, CONTRIBUTOR_BATCH_SIZE).map((batch, index) => ({
    batch: index + 1,
    files: batch.length,
    representativeFiles: limitArray(batch, CONTRIBUTOR_REPRESENTATIVE_ITEMS),
  }));
}

function summarizePrBatches(prs: any[]) {
  return chunkArray(prs, CONTRIBUTOR_BATCH_SIZE).map((batch, index) => ({
    batch: index + 1,
    prs: batch.length,
    states: batch.reduce((acc: Record<string, number>, pr: any) => {
      const key = pr.state ?? "unknown";
      acc[key] = (acc[key] ?? 0) + 1;
      return acc;
    }, {}),
    representativePrs: limitArrayFromEnd(batch, CONTRIBUTOR_REPRESENTATIVE_ITEMS).map((p: any) => ({
      number: p.number,
      title: p.title,
      state: p.state,
    })),
  }));
}

function summarizeAreaFocus(commits: any[]) {
  const areaMap = new Map<string, { commits: number; files: number }>();
  for (const commit of commits) {
    const files = (commit.fileList ?? []) as string[];
    const areasInCommit = new Set<string>(files.map((file) => bucketArea(file)));
    for (const area of areasInCommit) {
      const current = areaMap.get(area) ?? { commits: 0, files: 0 };
      current.commits += 1;
      current.files += files.filter((file) => bucketArea(file) === area).length;
      areaMap.set(area, current);
    }
  }

  return [...areaMap.entries()]
    .sort((a, b) => b[1].commits - a[1].commits || b[1].files - a[1].files)
    .slice(0, CONTRIBUTOR_REPRESENTATIVE_ITEMS)
    .map(([area, stats]) => ({ area, commits: stats.commits, files: stats.files }));
}

function summarizeRepresentativeCommits(commits: any[]) {
  return [...commits]
    .sort((a: any, b: any) => {
      const delta = ((b.insertions ?? 0) + (b.deletions ?? 0)) - ((a.insertions ?? 0) + (a.deletions ?? 0));
      if (delta !== 0) return delta;
      return (b.filesChanged ?? 0) - (a.filesChanged ?? 0);
    })
    .slice(0, CONTRIBUTOR_REPRESENTATIVE_ITEMS)
    .map((commit: any) => ({
      sha: commit.sha,
      date: commit.date,
      message: commit.message,
      filesChanged: commit.filesChanged ?? 0,
      linesChanged: (commit.insertions ?? 0) + (commit.deletions ?? 0),
      topFiles: limitArray(commit.fileList ?? [], CONTRIBUTOR_REPRESENTATIVE_ITEMS),
    }));
}

function normalizeRole(profile: any, payload: any): string {
  const commits = payload.contributorCommits ?? [];
  const monthsActive = new Set(
    commits.map((commit: any) => String(commit.date ?? "").slice(0, 7)).filter(Boolean)
  ).size;
  const totalCommits = Number(profile.totalCommits ?? commits.length ?? 0);
  const baseline = payload.projectContributorBaseline ?? {};
  const topContributorCommits = Math.max(Number(baseline.topContributorCommits ?? 0), 1);
  const totalMonthsInHistory = Math.max(Number(baseline.totalMonthsInHistory ?? 0), 1);
  const activeMonthRatio = monthsActive / totalMonthsInHistory;
  const commitRatio = totalCommits / topContributorCommits;

  // Compute owned area breadth from all touched files
  const ownedAreas = new Set<string>();
  for (const commit of commits) {
    for (const file of (commit.fileList ?? []) as string[]) {
      ownedAreas.add(bucketArea(file));
    }
  }
  const ownedAreaCount = ownedAreas.size;

  // Real review data
  const reviewStats = payload.collaborationSnapshot?.reviewStats ?? {};
  const reviewsGiven = reviewStats.reviewsGiven ?? 0;
  const approvalsGiven = reviewStats.approvalsGiven ?? 0;
  const uniqueReviewees = reviewStats.uniqueReviewees?.length ?? 0;

  // Core maintainer: dominates commits + touches many areas + actively reviews
  if (commitRatio >= 0.45 && activeMonthRatio >= 0.5 && reviewsGiven >= 3 && uniqueReviewees >= 2) {
    return "core_maintainer";
  }
  if (commitRatio >= 0.45 && activeMonthRatio >= 0.5 && totalCommits >= 30) {
    return "core_maintainer";
  }
  // Core maintainer via breadth: sustained activity across many areas
  if (commitRatio >= 0.3 && activeMonthRatio >= 0.4 && ownedAreaCount >= 5) {
    return "core_maintainer";
  }

  // Frequent contributor: consistent and active
  if (commitRatio >= 0.18 || activeMonthRatio >= 0.35 || totalCommits >= 15) {
    return "frequent_contributor";
  }
  // Frequent contributor via area breadth: wide cross-cutting contributor
  if (ownedAreaCount >= 4 && activeMonthRatio >= 0.25) {
    return "frequent_contributor";
  }
  // Frequent contributor: review-heavy (review-to-commit ratio skewed)
  if (reviewsGiven > 0 && reviewsGiven > totalCommits && approvalsGiven >= 2) {
    return "frequent_contributor";
  }

  // Newcomer: recent and small contribution footprint
  if (totalCommits <= 5 && activeMonthRatio <= 0.35) {
    return "newcomer";
  }

  return "occasional_contributor";
}

function buildContributorContext(payload: any): string {
  const commits = payload.contributorCommits ?? [];
  const prs = payload.contributorPrs ?? [];
  const collaboration = payload.collaborationSnapshot ?? {};

  const typeDist: Record<string, number> = {};
  for (const c of commits) {
    const msg = c.message?.toLowerCase() ?? "";
    const key = msg.startsWith("feat") ? "feature"
      : msg.startsWith("fix") ? "fix"
      : msg.startsWith("refactor") ? "refactor"
      : msg.startsWith("test") ? "test"
      : msg.startsWith("docs") ? "docs"
      : "other";
    typeDist[key] = (typeDist[key] ?? 0) + 1;
  }

  const totalAdded = commits.reduce((s: number, c: any) => s + (c.insertions ?? 0), 0);
  const totalDeleted = commits.reduce((s: number, c: any) => s + (c.deletions ?? 0), 0);
  const allFiles = [...new Set(commits.flatMap((c: any) => c.fileList ?? []))] as string[];
  const dates = commits.map((c: any) => c.date).filter(Boolean).sort();
  const commitsByMonth: Record<string, number> = {};
  for (const c of commits) {
    const month = (c.date ?? "").slice(0, 7);
    if (month) commitsByMonth[month] = (commitsByMonth[month] ?? 0) + 1;
  }

  // Timeline data
  const timeline = payload.collaboratorTimeline ?? {};

  return [
    `## Contributor: ${payload.username}`,
    `## Project: ${payload.projectName}`,
    ``,
    `### Summary`,
    `Total commits: ${commits.length}`,
    `Total PRs: ${prs.length}`,
    `Lines added/deleted: ${totalAdded} / ${totalDeleted}`,
    `Files touched: ${allFiles.length}`,
    `First contribution: ${dates[0] ?? ""}`,
    `Last contribution: ${dates[dates.length - 1] ?? ""}`,
    `Months active: ${Object.keys(commitsByMonth).length}`,
    `Consistency score: ${timeline.intensity?.consistencyScore ?? "—"}`,
    ``,
    `### Type Distribution`,
    `${JSON.stringify(typeDist)}`,
    ``,
    `### Monthly Activity`,
    `${JSON.stringify(commitsByMonth)}`,
    ``,
    `### Activity Phases (pre-computed)`,
    `${JSON.stringify((timeline.activityPhases ?? []).map((p: any) => ({ label: p.label, period: p.period, commits: p.commitCount, intensity: p.intensity })))}`,
    ``,
    `### Area Focus`,
    `${JSON.stringify(summarizeAreaFocus(commits))}`,
    ``,
    `### Shared Delivery Areas`,
    `${JSON.stringify(collaboration.sharedAreas ?? [])}`,
    ``,
    `### Frequent Collaboration Signals`,
    `${JSON.stringify(collaboration.frequentPeers ?? [])}`,
    ``,
    `### PR Review Activity (real data)`,
    `Reviews given: ${collaboration.reviewStats?.reviewsGiven ?? 0}`,
    `Reviews received: ${collaboration.reviewStats?.reviewsReceived ?? 0}`,
    `Approvals given: ${collaboration.reviewStats?.approvalsGiven ?? 0}`,
    `Changes requested: ${collaboration.reviewStats?.changesRequested ?? 0}`,
    `Unique reviewers of this contributor: ${(collaboration.reviewStats?.uniqueReviewers ?? []).join(", ")}`,
    `Unique reviewees by this contributor: ${(collaboration.reviewStats?.uniqueReviewees ?? []).join(", ")}`,
    ``,
    `### Representative Commits`,
    `${JSON.stringify(collaboration.representativeCommits ?? summarizeRepresentativeCommits(commits))}`,
    ``,
    `### PR Summaries`,
    `${JSON.stringify(collaboration.prSummaries ?? [])}`,
    ``,
    `### File Batch Summaries`,
    `${JSON.stringify(summarizeFileBatches(limitArray<string>(allFiles, config.preMetrics.ownershipTopFiles)))}`,
    ``,
    `### PR Batch Summaries`,
    `${JSON.stringify(summarizePrBatches(limitArrayFromEnd(prs, config.pipeline.stage2.maxPRsInContext)))}`,
  ].join("\n");
}

export const profileContributor: GraphNode<any> = async (state) => {
  const context = buildContributorContext(state);
  const profile = await invokeStructured(ContributorProfileSchema, [
    { role: "system", content: CONTRIBUTOR_PROMPT },
    { role: "user", content: context },
  ]) as any;

  return {
    contributorProfiles: [{
      ...profile,
      role: normalizeRole(profile, state),
      workedWith: limitArray((state.collaborationSnapshot?.frequentPeers ?? []).map((peer: any) => peer.username), 5),
      sharedHotspots: limitArray((state.collaborationSnapshot?.sharedAreas ?? []).map((area: any) => area.area), 5),
      keyCommits: limitArray((state.collaborationSnapshot?.representativeCommits ?? []).map((commit: any) => commit.sha), 5),
    }],
  };
};
