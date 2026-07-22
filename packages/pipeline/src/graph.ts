import { StateGraph, Send, START, END } from "@langchain/langgraph";
import { ReviewerStateSchema, config } from "@reviewer/core";
import { collectData } from "./collection/index.js";
import { resolveCanonicalUsername } from "./collection/linker.js";
import { analyzeProject } from "./analysis/project.js";
import { analyzeProjectHistory } from "./analysis/project-history.js";
import { profileContributor } from "./analysis/contributor.js";
import { dispatchContributionMetrics } from "./analysis/dispatch.js";
import { metricContribution } from "./analysis/contribution.js";
import { synthesizeReport } from "./analysis/synthesis.js";
import { handleError } from "./error.js";
import { chunkArray, limitArray } from "./limits.js";
import { bucketArea } from "./path-utils.js";

type GraphState = typeof ReviewerStateSchema.State;

function roundMetric(value: number, digits = 1): number {
  if (!Number.isFinite(value)) return 0;
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

function buildContributorCollaborationSnapshot(
  username: string,
  contributorCommits: any[],
  contributorPrs: any[],
  areaAuthors: Map<string, Set<string>>,
  fileAuthors: Map<string, Set<string>>,
  allPrs?: any[],
) {
  const contributorFiles = new Set<string>();
  const contributorAreas = new Map<string, number>();

  for (const commit of contributorCommits) {
    const uniqueAreas = new Set<string>();
    for (const file of commit.fileList ?? []) {
      contributorFiles.add(file);
      const area = bucketArea(file);
      contributorAreas.set(area, (contributorAreas.get(area) ?? 0) + 1);
      uniqueAreas.add(area);
    }
    for (const area of uniqueAreas) {
      contributorAreas.set(area, contributorAreas.get(area) ?? 1);
    }
  }

  const peerOverlap = new Map<string, { sharedFiles: number; sharedAreas: Set<string> }>();
  for (const file of contributorFiles) {
    const area = bucketArea(file);
    for (const peer of fileAuthors.get(file) ?? []) {
      if (peer === username) continue;
      const current = peerOverlap.get(peer) ?? { sharedFiles: 0, sharedAreas: new Set<string>() };
      current.sharedFiles += 1;
      current.sharedAreas.add(area);
      peerOverlap.set(peer, current);
    }
  }

  const sharedAreas = limitArray(
    [...contributorAreas.entries()]
      .filter(([area]) => (areaAuthors.get(area)?.size ?? 0) > 1)
      .sort((a, b) => b[1] - a[1])
      .map(([area, touches]) => ({
        area,
        contributorTouches: touches,
        totalAuthors: areaAuthors.get(area)?.size ?? 0,
        peers: [...(areaAuthors.get(area) ?? [])].filter((author) => author !== username).slice(0, 4),
      })),
    6,
  );

  const frequentPeers = limitArray(
    [...peerOverlap.entries()]
      .sort((a, b) => b[1].sharedFiles - a[1].sharedFiles || b[1].sharedAreas.size - a[1].sharedAreas.size)
      .map(([peer, overlap]) => ({
        username: peer,
        sharedFiles: overlap.sharedFiles,
        sharedAreas: [...overlap.sharedAreas],
      })),
    6,
  );

  const representativeCommits = limitArray(
    [...contributorCommits]
      .sort((a: any, b: any) => {
        const linesDelta = ((b.insertions ?? 0) + (b.deletions ?? 0)) - ((a.insertions ?? 0) + (a.deletions ?? 0));
        if (linesDelta !== 0) return linesDelta;
        return (b.filesChanged ?? 0) - (a.filesChanged ?? 0);
      })
      .map((commit: any) => ({
        sha: commit.sha,
        date: commit.date,
        message: commit.message,
        filesChanged: commit.filesChanged ?? 0,
        linesChanged: (commit.insertions ?? 0) + (commit.deletions ?? 0),
      })),
    5,
  );

  // Compute real PR review stats for this contributor
  let reviewsGiven = 0;
  let reviewsReceived = 0;
  let approvalsGiven = 0;
  let changesRequested = 0;
  const uniqueReviewers = new Set<string>();
  const uniqueReviewees = new Set<string>();

  for (const pr of allPrs ?? []) {
    // PRs authored by this contributor — reviews received from others
    if ((pr.author ?? "") === username) {
      for (const review of pr.reviews ?? []) {
        if (review.reviewer !== username) {
          reviewsReceived++;
          uniqueReviewers.add(review.reviewer);
          if (review.state === "changes_requested") changesRequested++;
        }
      }
    }
    // Reviews given by this contributor on other people's PRs
    if (pr.author !== username) {
      for (const review of pr.reviews ?? []) {
        if (review.reviewer === username) {
          reviewsGiven++;
          uniqueReviewees.add(pr.author);
          if (review.state === "approved") approvalsGiven++;
        }
      }
    }
  }

  const prSummaries = limitArray(
    [...contributorPrs]
      .sort((a: any, b: any) => String(b.createdAt ?? "").localeCompare(String(a.createdAt ?? "")))
      .map((pr: any) => ({
        number: pr.number,
        title: pr.title,
        state: pr.state,
        labels: limitArray(pr.labels ?? [], 4),
        mergeHours: pr.createdAt && pr.mergedAt
          ? roundMetric((new Date(pr.mergedAt).getTime() - new Date(pr.createdAt).getTime()) / 3_600_000)
          : null,
      })),
    5,
  );

  return {
    sharedAreas,
    frequentPeers,
    representativeCommits,
    prSummaries,
    reviewStats: {
      reviewsGiven,
      reviewsReceived,
      approvalsGiven,
      changesRequested,
      uniqueReviewers: [...uniqueReviewers],
      uniqueReviewees: [...uniqueReviewees],
    },
  };
}

function fanOutContributors(state: GraphState): string | Send[] {
  const usernames = limitArray<string>(state.contributorsOfInterest ?? [], config.pipeline.stage2.maxProfiles);
  if (usernames.length === 0) return "analyzeProjectHistory";

  const identityMap = (state.linkedData as any)?.authorIdentityMap ?? {};

  // Defensive dedup: resolve each username to its canonical form and skip
  // any that have already been emitted (guards against Phase-3 merges that
  // may leave stale entries in contributorsOfInterest).
  const seenCanonicals = new Set<string>();
  const dedupedUsernames = usernames.filter((u: string) => {
    const canonical = resolveCanonicalUsername(u, undefined, identityMap);
    if (seenCanonicals.has(canonical)) return false;
    seenCanonicals.add(canonical);
    return true;
  });

  const areaAuthors = new Map<string, Set<string>>();
  const fileAuthors = new Map<string, Set<string>>();
  const commitsPerAuthor = new Map<string, number>();
  const monthsInHistory = new Set<string>();

  // Build area/file authors using canonical identities
  for (const commit of state.commitsRaw ?? []) {
    const canonical = resolveCanonicalUsername(commit.author, commit.email, identityMap);
    commitsPerAuthor.set(canonical, (commitsPerAuthor.get(canonical) ?? 0) + 1);
    if (typeof commit.date === "string" && commit.date.slice(0, 7)) monthsInHistory.add(commit.date.slice(0, 7));
    for (const file of commit.fileList ?? []) {
      const area = bucketArea(file);
      (areaAuthors.get(area) ?? areaAuthors.set(area, new Set<string>()).get(area)!).add(canonical);
      (fileAuthors.get(file) ?? fileAuthors.set(file, new Set<string>()).get(file)!).add(canonical);
    }
  }

  const topContributorCommits = Math.max(...commitsPerAuthor.values(), 0);

  // Build PR lookup by canonical identity
  const prsByCanonical: Record<string, typeof state.prsRaw> = {};
  for (const pr of state.prsRaw ?? []) {
    const canonical = resolveCanonicalUsername(pr.author, undefined, identityMap);
    (prsByCanonical[canonical] ??= []).push(pr);
  }

  return dedupedUsernames.map((username: string) =>
    {
      const canonical = resolveCanonicalUsername(username, undefined, identityMap);

      // Filter commits by any identity that resolves to the same canonical username
      const contributorCommits = (state.commitsRaw ?? []).filter((c: any) =>
        resolveCanonicalUsername(c.author, c.email, identityMap) === canonical
      );
      const contributorPrs = prsByCanonical[canonical] ?? [];

      return new Send("profileContributor", {
        username: canonical,
        contributorCommits,
        contributorPrs,
        projectName: (state.projectProfile as any)?.name ?? "",
        projectContributorBaseline: {
          topContributorCommits,
          totalMonthsInHistory: monthsInHistory.size,
        },
        collaborationSnapshot: buildContributorCollaborationSnapshot(
          canonical,
          contributorCommits,
          contributorPrs,
          areaAuthors,
          fileAuthors,
          state.prsRaw,
        ),
      });
    }
  );
}

export function buildContributionBatches(preparedContributions: any[], maxWorkers: number): any[][] {
  if (preparedContributions.length === 0) return [];

  const workerCount = Math.max(1, Math.min(maxWorkers, preparedContributions.length));
  const batchSize = Math.ceil(preparedContributions.length / workerCount);
  return chunkArray(preparedContributions, batchSize);
}

function fanOutContributions(state: GraphState): string | Send[] {
  const prepared = limitArray(state.preparedContributions ?? [], config.pipeline.stage3.maxMetrics);
  if (prepared.length === 0) return "synthesizeReport";
  return buildContributionBatches(prepared, config.concurrency.maxWorkers).map((batch: any[]) =>
    new Send("metricContribution", {
      contributionBatch: batch,
    })
  );
}

export function buildReviewerGraph() {
  return new StateGraph(ReviewerStateSchema)
    .addNode("collectData", collectData, {
      retryPolicy: {
        maxAttempts: config.retry.nodes.collectData.maxAttempts,
        initialInterval: config.retry.nodes.collectData.initialIntervalMs,
      },
    })
    .addNode("analyzeProject", analyzeProject, {
      retryPolicy: {
        maxAttempts: config.retry.nodes.analyzeProject.maxAttempts,
        initialInterval: config.retry.nodes.analyzeProject.initialIntervalMs,
      },
    })
    .addNode("analyzeProjectHistory", analyzeProjectHistory, {
      retryPolicy: {
        maxAttempts: config.retry.nodes.analyzeProject.maxAttempts,
        initialInterval: config.retry.nodes.analyzeProject.initialIntervalMs,
      },
    })
    .addNode("profileContributor", profileContributor, {
      retryPolicy: {
        maxAttempts: config.retry.nodes.profileContributor.maxAttempts,
        initialInterval: config.retry.nodes.profileContributor.initialIntervalMs,
      },
    })
    .addNode("dispatchContributionMetrics", dispatchContributionMetrics)
    .addNode("metricContribution", metricContribution, {
      retryPolicy: {
        maxAttempts: config.retry.nodes.metricContribution.maxAttempts,
        initialInterval: config.retry.nodes.metricContribution.initialIntervalMs,
      },
    })
    .addNode("synthesizeReport", synthesizeReport, {
      retryPolicy: {
        maxAttempts: config.retry.nodes.synthesizeReport.maxAttempts,
        initialInterval: config.retry.nodes.synthesizeReport.initialIntervalMs,
      },
    })
    .addNode("handleError", handleError)
    .addEdge(START, "collectData")
    .addConditionalEdges(
      "collectData",
      (s: GraphState) => (s.errors?.length ?? 0) > 0 ? "handleError" : "analyzeProject",
      ["analyzeProject", "handleError"]
    )
    .addConditionalEdges("analyzeProject", fanOutContributors, [
      "profileContributor",
      "analyzeProjectHistory",
    ])
    .addEdge("profileContributor", "analyzeProjectHistory")
    .addConditionalEdges(
      "analyzeProjectHistory",
      (s: GraphState) => (s.errors?.length ?? 0) > 0 ? "handleError" : "dispatchContributionMetrics",
      ["dispatchContributionMetrics", "handleError"]
    )
    .addConditionalEdges(
      "dispatchContributionMetrics",
      fanOutContributions,
      ["metricContribution", "synthesizeReport"]
    )
    .addEdge("metricContribution", "synthesizeReport")
    .addConditionalEdges(
      "synthesizeReport",
      (s: GraphState) => (s.errors?.length ?? 0) > 0 ? "handleError" : END,
      ["handleError", "__end__"]
    )
    .addEdge("handleError", END)
    .compile();
}

let _graph: ReturnType<typeof buildReviewerGraph> | null = null;

export function getReviewerGraph() {
  if (!_graph) _graph = buildReviewerGraph();
  return _graph;
}

export const reviewerGraph = getReviewerGraph();
