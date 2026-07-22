import type { GraphNode } from "@langchain/langgraph";
import { ReviewerStateSchema } from "@reviewer/core";
import { ContributionMetricSchema } from "@reviewer/core";
import { config } from "@reviewer/core";
import { invokeStructured } from "./shared.js";
import { CONTRIBUTION_PROMPT } from "../prompts/contribution.js";
import { isUnlimited, limitString } from "../limits.js";
import { mapWithConcurrency } from "../concurrency.js";

function smartTruncateDiff(diff: string, maxChars: number = 8000): string {
  if (isUnlimited(maxChars)) return diff;
  if (diff.length <= maxChars) return diff;
  const delimiter = "diff --git ";
  const files = diff.split(delimiter);
  const charsPerFile = Math.floor(maxChars / Math.max(files.length - 1, 1));
  const result = [files[0]];
  for (let i = 1; i < files.length; i++) {
    result.push(files[i].slice(0, charsPerFile));
  }
  return result.join(delimiter);
}

function buildContributionContext(payload: any): string {
  const q: any = payload.quantitative ?? {};
  return [
    `## Commit: ${payload.commitSha}`,
    `## Author: ${payload.commitData?.author ?? ""}`,
    `## Date: ${payload.commitData?.date ?? ""}`,
    `## Message: ${payload.commitData?.message ?? ""}`,
    ``,
    `### Quantitative Metrics`,
    `Files changed: ${q.filesChanged}`,
    `Lines: +${q.linesAdded} / -${q.linesDeleted}`,
    `Test files touched: ${q.testFilesTouched}`,
    `Config files touched: ${q.configFilesTouched}`,
    `CI files touched: ${q.ciFilesTouched}`,
    ``,
    payload.prContext
      ? [`### PR Context`,
        `PR #${payload.prContext.number}: ${payload.prContext.title}`,
        `State: ${payload.prContext.state}`].join("\n")
      : "### No PR context available",
    ``,
    payload.agentTrace
      ? [`### Agent Trace`,
        `Agent: ${payload.agentTrace.agent ?? "unknown"}`,
        `Session: ${payload.agentTrace.sessionId ?? ""}`,
        `Files edited: ${JSON.stringify(payload.agentTrace.filesEdited ?? [])}`].join("\n")
      : "### No agent trace available for this commit",
    ``,
    `### Diff (truncated)`,
    limitString(payload.diff ?? "(no diff)", config.diff.maxCharsForLLM),
  ].join("\n");
}

export function normalizeContributionMetric(metric: any, payload: any) {
  return {
    ...metric,
    commitSha: payload.commitSha ?? metric.commitSha ?? "",
    author: payload.commitData?.author ?? metric.author ?? "",
    date: payload.commitData?.date ?? metric.date ?? "",
    message: payload.commitData?.message ?? metric.message ?? "",
    prNumber: payload.prContext?.number ?? null,
    quantitative: payload.quantitative ?? metric.quantitative ?? {},
    agentAssisted: Boolean(payload.agentTrace),
    agentName: payload.agentTrace?.agent ?? "",
  };
}

export function buildContributionPayload(state: any) {
  return {
    commitSha: state.commitSha,
    commitData: state.commitData ?? {},
    quantitative: state.quantitative ?? {},
    diff: smartTruncateDiff(state.diff ?? state.commitData?.diff ?? "", config.diff.maxCharsForLLM),
    prContext: state.prContext ?? null,
    agentTrace: state.agentTrace ?? null,
    projectName: state.projectName ?? "",
  };
}

/**
 * Tenta invocar o LLM com retry exponencial a nível de item.
 * Isso evita que uma falha transitória em um único commit force o retry
 * de todo o batch pelo LangGraph.
 */
async function invokeWithItemRetry(
  messages: Array<{ role: "system" | "user"; content: string }>,
  maxAttempts: number,
  initialDelayMs: number,
): Promise<any> {
  let lastError: unknown;
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    try {
      return await invokeStructured(ContributionMetricSchema, messages);
    } catch (err) {
      lastError = err;
      if (attempt < maxAttempts - 1) {
        await new Promise((resolve) => setTimeout(resolve, initialDelayMs * 2 ** attempt));
      }
    }
  }
  throw lastError;
}

export const metricContribution: GraphNode<any> = async (state) => {
  const batch = Array.isArray(state.contributionBatch) && state.contributionBatch.length > 0
    ? state.contributionBatch
    : [buildContributionPayload(state)];

  const contributionMetrics = await mapWithConcurrency(
    batch,
    async (item: any) => {
      const payload = buildContributionPayload(item);
      const context = buildContributionContext(payload);
      const metric = await invokeWithItemRetry(
        [
          { role: "system", content: CONTRIBUTION_PROMPT },
          { role: "user", content: context },
        ],
        /* maxAttempts */ 3,
        /* initialDelayMs */ 1000,
      ) as any;
      return normalizeContributionMetric(metric, payload);
    },
    {
      concurrency: config.concurrency.batchItemConcurrency,
      delayMs: config.concurrency.dispatchDelayMs,
    },
  );

  return { contributionMetrics };
};
