import type { GraphNode } from "@langchain/langgraph";
import { ReviewerStateSchema } from "@reviewer/core";
import { config } from "@reviewer/core";
import { cloneRepo, getCommitLog, getDiff } from "./git-client.js";
import { fetchRepoData } from "./github-client.js";
import { parseConfigs } from "./config-parser.js";
import { selectForDeepAnalysis } from "./classifier.js";
import { linkData } from "./linker.js";
import { computePreMetrics } from "./pre-metrics.js";
import { partitionHistory, getPartitionGranularity } from "./partition.js";
import { buildCollaboratorTimeline } from "./timeline.js";
import { analyzeArchitecture } from "./architecture.js";
import { scanSecrets, scanDependencies } from "./security.js";
import { computeAreaOwnership, detectHandoffs, computeCollaborationMetrics } from "./ownership.js";
import { mapWithConcurrency } from "../concurrency.js";
import * as fs from "fs/promises";

type GraphState = typeof ReviewerStateSchema.State;
type GraphReturn = Partial<GraphState>;

async function readProjectStructure(repoPath: string): Promise<Record<string, unknown>> {
  const structure: Record<string, unknown> = {};
  try {
    const entries = await fs.readdir(repoPath, { withFileTypes: true });
    for (const e of entries) {
      if (e.name.startsWith(".") || e.name === "node_modules") continue;
      structure[e.name] = e.isDirectory() ? "dir" : "file";
    }
  } catch {}
  return structure;
}

export const collectData: GraphNode<GraphState> = async (state): Promise<GraphReturn> => {
  const errors: string[] = [];

  // 1. Clone repo
  let repoPath = "";
  try {
    repoPath = await cloneRepo(state.repoUrl, state.targetBranch);
  } catch (err: any) {
    return { errors: [`Failed to clone repository: ${err?.message ?? err}`], progress: 0 };
  }

  // 2. Parse owner/repo from URL
  const match = state.repoUrl.match(/github\.com\/([^/]+)\/([^/.]+)/);
  const owner = match?.[1] ?? "";
  const repoName = match?.[2] ?? "";

  // 3. Git data
  const commitsRaw = await getCommitLog(repoPath);

  // Pre-compute diff maps for key commits
  const shas = selectForDeepAnalysis(commitsRaw, config.classifier.maxDeepAnalysis, 0);
  const diffTargets = commitsRaw.filter((commit) => shas.includes(commit.sha));

  const diffPromise = mapWithConcurrency(
    diffTargets,
    async (commit) => {
      try {
        commit.diff = await getDiff(repoPath, commit.sha);
      } catch {}
      return commit.sha;
    },
    {
      concurrency: config.concurrency.useSemaphore ? config.concurrency.maxWorkers : 0,
      delayMs: config.concurrency.dispatchDelayMs,
    }
  );

  // 4. GitHub data
  const githubPromise = owner && repoName && config.github.token
    ? fetchRepoData(owner, repoName).catch(() => ({ prs: [], issues: [], readme: "" }))
    : Promise.resolve({ prs: [], issues: [], readme: "" });
  const configsPromise = parseConfigs(repoPath).catch(() => ({}));
  const structurePromise = readProjectStructure(repoPath);

  const [, gh, configs, structure] = await Promise.all([
    diffPromise,
    githubPromise,
    configsPromise,
    structurePromise,
  ]);

  const prsRaw = gh.prs;
  const issuesRaw = gh.issues;
  const readmeContent = gh.readme;

  // 7. Pre-computed metrics
  const linkedData = linkData(commitsRaw, prsRaw, issuesRaw);
  const preComputedMetrics = computePreMetrics(commitsRaw, prsRaw, linkedData.authorIdentityMap);

  // Partition history into time blocks
  const granularity = getPartitionGranularity(commitsRaw.length);
  const timeBlocks = partitionHistory(commitsRaw, [], linkedData.authorIdentityMap, granularity);

  // Build collaborator timelines
  const collaboratorTimelinesMap = buildCollaboratorTimeline(commitsRaw, timeBlocks, linkedData.authorIdentityMap);
  const collaboratorTimelines: Record<string, any> = {};
  for (const [key, tl] of collaboratorTimelinesMap) {
    collaboratorTimelines[key] = tl;
  }

  // Architecture metrics
  const architectureMetrics = analyzeArchitecture(commitsRaw);

  // Security scan
  const secretFindings = scanSecrets(commitsRaw);
  const depFindings = await scanDependencies(repoPath, configs as Record<string, unknown>);
  const securityFindings = [...secretFindings, ...depFindings];

  // Ownership & handoffs
  const areaOwnership = computeAreaOwnership(commitsRaw, linkedData.authorIdentityMap);
  const handoffs = detectHandoffs(commitsRaw, areaOwnership, linkedData.authorIdentityMap);
  const collaborationMetrics = computeCollaborationMetrics(areaOwnership, handoffs);

  return {
    repoPath,
    commitsRaw,
    prsRaw,
    issuesRaw,
    readmeContent,
    configs,
    projectStructure: structure,
    linkedData,
    preComputedMetrics,
    timeBlocks,
    collaboratorTimelines,
    architectureMetrics,
    securityFindings,
    areaOwnership,
    handoffs,
    collaborationMetrics,
    progress: 0.15,
  };
};
