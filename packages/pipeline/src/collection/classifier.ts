import type { CommitData } from "./git-client.js";
import { config } from "@reviewer/core";
import { limitArray } from "../limits.js";

export function scoreCommit(commit: CommitData): number {
  let score = 0;
  const msg = commit.message.toLowerCase();
  const w = config.classifier.weights;

  if (msg.includes("feat:") || msg.includes("feature") || msg.includes("adds ")) score += w.feature;
  if (msg.includes("fix:") || msg.includes("bug") || msg.includes("patch")) score += w.fix;
  if (msg.includes("security") || msg.includes("vuln") || msg.includes("cve")) score += w.security;
  if (msg.includes("breaking") || msg.includes("major") || msg.includes("!:")) score += w.breaking;
  if (msg.includes("refactor") || msg.includes("cleanup")) score += w.refactor;
  if (msg.includes("perf:") || msg.includes("performance") || msg.includes("optimize")) score += w.perf;
  if (msg.includes("revert")) score += w.revert;

  const skipPrefixes = config.classifier.skipPrefixes;
  if (skipPrefixes.some((p: string) => msg.startsWith(p))) score += w.chore;

  score += Math.min(commit.filesChanged * w.perFileWeight, w.perFileCap);
  score += Math.min((commit.insertions + commit.deletions) / w.perLineDivisor, w.perLineCap);

  const sensitivePatterns = config.classifier.sensitivePatterns;
  const fileText = commit.fileList.join(" ");
  if (sensitivePatterns.some((p: string) => new RegExp(p, "i").test(fileText))) {
    score += config.classifier.sensitiveWeight;
  }

  return score;
}

export function selectForDeepAnalysis(
  commits: CommitData[],
  maxCount: number,
  minScore: number,
): string[] {
  const ranked = commits
    .map((c) => ({ sha: c.sha, score: scoreCommit(c) }))
    .filter((c) => c.score >= minScore)
    .sort((a, b) => b.score - a.score)
    .map((c) => c.sha);

  return limitArray(ranked, maxCount);
}
