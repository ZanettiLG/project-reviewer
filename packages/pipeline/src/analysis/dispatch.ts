import type { GraphNode } from "@langchain/langgraph";
import { ReviewerStateSchema } from "@reviewer/core";
import { config } from "@reviewer/core";
import { isUnlimited } from "../limits.js";
import type { AuthorIdentityMap } from "../collection/linker.js";
import { resolveCanonicalUsername } from "../collection/linker.js";

type GraphState = typeof ReviewerStateSchema.State;
type FileChurnEntry = { path: string; changes: number; authors: string[]; lastTouched: string };

export function smartTruncateDiff(diff: string, maxChars: number = 8000): string {
  if (isUnlimited(maxChars)) return diff;
  if (diff.length <= maxChars) return diff;
  const delimiter = "diff --git ";
  const files = diff.split(delimiter);
  const charsPerFile = Math.floor(maxChars / Math.max(files.length - 1, 1));
  const result = [files[0]];
  for (let i = 1; i < files.length; i++) result.push(files[i].slice(0, charsPerFile));
  return result.join(delimiter);
}

export function isTestFile(p: string) { return /\.(test|spec)\.[jt]sx?$/.test(p) || p.includes("__tests__/") || p.includes("/tests/"); }
export function isConfigFile(p: string) { return /\.(json|yaml|yml|toml|cfg|ini)$/.test(p) && !p.startsWith("src/"); }
export function isCIFile(p: string) { return p.startsWith(".github/workflows/") || p.includes("Dockerfile") || p.includes("docker-compose"); }

export function computeQuantitative(
  commitData: any,
  fileChurn: FileChurnEntry[] = [],
  authorIdentityMap: AuthorIdentityMap = {},
) {
  const files = commitData.fileList ?? [];
  const diff = commitData.diff ?? "";

  // Compute test lines from diff by parsing file-by-file sections
  let testLinesAdded = 0;
  let testLinesDeleted = 0;
  const diffFiles = diff.split("diff --git ");
  for (const section of diffFiles) {
    if (!section.trim()) continue;
    const headerLines = section.split("\n");
    const filePathMatch = headerLines[0]?.match(/b\/(.+)$/);
    const filePath = filePathMatch ? filePathMatch[1] : "";
    if (!filePath || !isTestFile(filePath)) continue;

    for (const line of headerLines) {
      if (line.startsWith("+") && !line.startsWith("+++")) testLinesAdded++;
      if (line.startsWith("-") && !line.startsWith("---")) testLinesDeleted++;
    }
  }

  // Compute churn score from fileChurn data
  let churnScore = 0;
  for (const f of files) {
    const entry = fileChurn.find((e: FileChurnEntry) => e.path === f || e.path.endsWith("/" + f));
    if (entry && entry.changes > churnScore) {
      churnScore = entry.changes;
    }
  }

  // Complexity delta: estimated from diff size per file
  const totalLines = (commitData.insertions ?? 0) + (commitData.deletions ?? 0);
  const complexityDelta = commitData.filesChanged > 0
    ? Math.round((totalLines / commitData.filesChanged) * 10) / 10
    : 0;

  return {
    filesChanged: commitData.filesChanged ?? 0,
    linesAdded: commitData.insertions ?? 0,
    linesDeleted: commitData.deletions ?? 0,
    lineRatio: (commitData.insertions ?? 0) / Math.max((commitData.insertions ?? 0) + (commitData.deletions ?? 0), 1),
    testFilesTouched: files.filter(isTestFile).length,
    testLinesAdded,
    testLinesDeleted,
    configFilesTouched: files.filter(isConfigFile).length,
    ciFilesTouched: files.filter(isCIFile).length,
    binaryFilesTouched: files.filter((f: string) => /\.(png|jpg|gif|ico|woff2?|ttf)$/i.test(f)).length,
    churnScore,
    complexityDelta,
  };
}

export const dispatchContributionMetrics: GraphNode<GraphState> = async (state) => {
  const commitMap = new Map((state.commitsRaw ?? []).map((c: any) => [c.sha, c]));
  const fileChurn: FileChurnEntry[] = (state.preComputedMetrics as any)?.fileChurn ?? [];
  const authorIdentityMap: AuthorIdentityMap = (state.linkedData as any)?.authorIdentityMap ?? {};
  const prepared: any[] = [];

  for (const sha of state.keyContributionShas ?? []) {
    const commitData: any = commitMap.get(sha);
    if (!commitData) continue;

    const linkedPR: number | undefined = (state.linkedData as any)?.commitToPR?.[sha];
    const pr: any = (state.prsRaw ?? []).find((p: any) => p.number === linkedPR);

    prepared.push({
      commitSha: sha,
      commitData: {
        sha: commitData.sha,
        author: commitData.author,
        date: commitData.date,
        message: commitData.message,
        fileList: commitData.fileList,
        insertions: commitData.insertions,
        deletions: commitData.deletions,
        filesChanged: commitData.filesChanged,
      },
      quantitative: computeQuantitative(commitData, fileChurn, authorIdentityMap),
      diff: smartTruncateDiff(commitData.diff ?? "", config.diff.maxCharsForLLM),
      prContext: pr ? { number: pr.number, title: pr.title, state: pr.state } : null,
      agentTrace: (state.agentTraces ?? []).find((trace: any) => trace.linkedCommitSha === sha) ?? null,
      projectName: (state.projectProfile as any)?.name ?? "",
    });
  }

  return { preparedContributions: prepared };
};
