import type { GraphNode } from "@langchain/langgraph";
import { ReviewerStateSchema } from "@reviewer/core";
import { ReportSchema } from "@reviewer/core";
import { config } from "@reviewer/core";
import { invokeStructured } from "./shared.js";
import { SYNTHESIS_PROMPT } from "../prompts/synthesis.js";
import { chunkArray, limitArray } from "../limits.js";
import { bucketArea } from "../path-utils.js";
import { isTestFile } from "./dispatch.js";
import { computeProjectScorecard, computeContributorScorecard } from "./scorecard.js";

type GraphState = typeof ReviewerStateSchema.State;
const SYNTHESIS_BATCH_SIZE = 50;
const REPRESENTATIVE_BATCH_ITEMS = 5;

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

function roundMetric(value: number, digits = 1): number {
  if (!Number.isFinite(value)) return 0;
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

function average(values: number[], digits = 1): number {
  if (values.length === 0) return 0;
  return roundMetric(values.reduce((sum, value) => sum + value, 0) / values.length, digits);
}

function firstNonEmpty(values: unknown[]): string {
  for (const value of values) {
    if (typeof value === "string" && value.trim()) return value.trim();
  }
  return "";
}

function normalizeStringArray(values: unknown, limit?: number): string[] {
  const normalized = Array.isArray(values)
    ? values.filter((value): value is string => typeof value === "string" && value.trim().length > 0)
    : [];
  return typeof limit === "number" ? limitArray(normalized, limit) : normalized;
}

function countBy(values: Array<string | null | undefined>): Record<string, number> {
  const buckets: Record<string, number> = {};
  for (const value of values) {
    const key = typeof value === "string" && value.trim() ? value : "unknown";
    buckets[key] = (buckets[key] ?? 0) + 1;
  }
  return buckets;
}

function normalizeActorName(name: unknown): string {
  return typeof name === "string" ? name.trim().toLowerCase() : "";
}

function buildContributorAliases(profile: any): string[] {
  return [profile.username, profile.displayName]
    .map((name) => normalizeActorName(name))
    .filter(Boolean);
}

function contributorMatches(profile: any, candidate: unknown): boolean {
  const normalizedCandidate = normalizeActorName(candidate);
  if (!normalizedCandidate) return false;
  return buildContributorAliases(profile).includes(normalizedCandidate);
}

function summarizeCommitReference(commit: any): string {
  const sha = typeof commit?.sha === "string" ? commit.sha.slice(0, 7) : "unknown";
  const message = typeof commit?.message === "string" ? commit.message.trim() : "";
  return message ? `${sha} - ${message}` : sha;
}

function riskWeight(level: string | undefined): number {
  switch (level) {
    case "critical":
      return 4;
    case "high":
      return 3;
    case "medium":
      return 2;
    case "low":
      return 1;
    default:
      return 0;
  }
}

export function buildAggregateMetrics(state: GraphState) {
  const metrics = state.contributionMetrics ?? [];
  const profiles = state.contributorProfiles ?? [];
  const pre = state.preComputedMetrics as any;
  const commits = state.commitsRaw ?? [];

  const historyFilesPerCommit = commits.map((commit: any) => commit.filesChanged ?? 0);
  const historyLinesPerCommit = commits.map((commit: any) => (commit.insertions ?? 0) + (commit.deletions ?? 0));
  const analyzedFilesPerContribution = metrics.map((metric: any) => metric.quantitative?.filesChanged ?? 0);
  const analyzedLinesPerContribution = metrics.map(
    (metric: any) => (metric.quantitative?.linesAdded ?? 0) + (metric.quantitative?.linesDeleted ?? 0)
  );
  const commitsWithTestsInHistory = commits.filter((commit: any) =>
    (commit.fileList ?? []).some((file: string) => isTestFile(file))
  ).length;
  const analyzedContributionsWithTests = metrics.filter(
    (metric: any) => (metric.quantitative?.testFilesTouched ?? 0) > 0
  ).length;

  const areaScores = new Map<string, number>();
  for (const entry of pre?.fileChurn ?? []) {
    const area = bucketArea(entry.path ?? "");
    areaScores.set(area, (areaScores.get(area) ?? 0) + (entry.changes ?? 0));
  }

  return {
    totalContributionsAnalyzed: metrics.length,
    qualityDistribution: countBy(metrics.map((metric: any) => metric.qualitative?.codeQuality)),
    riskDistribution: countBy(metrics.map((metric: any) => metric.qualitative?.riskLevel)),
    typeDistribution: metrics.length > 0
      ? countBy(metrics.map((metric: any) => metric.qualitative?.type))
      : { ...(pre?.typeDistribution ?? {}) },
    avgFilesPerCommit: average(analyzedFilesPerContribution.length > 0 ? analyzedFilesPerContribution : historyFilesPerCommit),
    avgLinesPerCommit: average(analyzedLinesPerContribution.length > 0 ? analyzedLinesPerContribution : historyLinesPerCommit),
    avgTestRatio: roundMetric(metrics.length > 0 ? (analyzedContributionsWithTests / metrics.length) * 100 : 0),
    totalCommitsInHistory: commits.length,
    commitsWithTestsInHistory,
    historyTestCommitRatio: roundMetric(commits.length > 0 ? (commitsWithTestsInHistory / commits.length) * 100 : 0),
    analyzedContributionsWithTests,
    analyzedContributionTestRatio: roundMetric(metrics.length > 0 ? (analyzedContributionsWithTests / metrics.length) * 100 : 0),
    historyAvgFilesPerCommit: average(historyFilesPerCommit),
    historyAvgLinesPerCommit: average(historyLinesPerCommit),
    avgFilesPerAnalyzedContribution: average(analyzedFilesPerContribution),
    avgLinesPerAnalyzedContribution: average(analyzedLinesPerContribution),
    avgPrTimeToMergeHours: average(
      profiles
        .map((profile: any) => Number(profile.avgPrTimeToMergeHours ?? 0))
        .filter((value: number) => Number.isFinite(value))
    ),
    topContributorsByQuality: limitArray(
      [...profiles].sort((a: any, b: any) => (b.codeQualityScore ?? 0) - (a.codeQualityScore ?? 0)),
      config.pipeline.stage4.maxContributorSummaries
    )
      .map((profile: any) => ({
        username: profile.displayName || profile.username || "unknown",
        score: profile.codeQualityScore ?? 0,
      })),
    topChurnAreas: limitArray(
      [...areaScores.entries()].sort((a, b) => b[1] - a[1]),
      config.preMetrics.churnTopFiles
    )
      .map(([area, churnScore]) => ({ area, churnScore })),
    velocityTrend: (pre?.commitsPerMonth ?? []).map((entry: any) => ({
      period: entry.month ?? "",
      commitCount: entry.count ?? 0,
      linesChanged: (entry.linesAdded ?? 0) + (entry.linesDeleted ?? 0),
    })),
    agentAssistedPercent: roundMetric(
      metrics.length > 0
        ? (metrics.filter((metric: any) => metric.agentAssisted).length / metrics.length) * 100
        : 0
    ),
  };
}

function buildContributorBatchSummaries(profiles: any[]) {
  return chunkArray(
    [...profiles].sort((a: any, b: any) => (b.codeQualityScore ?? 0) - (a.codeQualityScore ?? 0)),
    SYNTHESIS_BATCH_SIZE
  ).map((batch, index) => ({
    batch: index + 1,
    contributors: batch.length,
    avgScore: average(batch.map((profile: any) => profile.codeQualityScore ?? 0)),
    roles: countBy(batch.map((profile: any) => profile.role)),
    representativeContributors: limitArray(batch, REPRESENTATIVE_BATCH_ITEMS).map((profile: any) => ({
      username: profile.displayName || profile.username || "unknown",
      role: profile.role || "unknown",
      score: profile.codeQualityScore ?? 0,
      highlights: profile.primaryFocus || "",
    })),
  }));
}

function buildContributionBatchSummaries(metrics: any[]) {
  return chunkArray(metrics, SYNTHESIS_BATCH_SIZE).map((batch, index) => {
    const representative = [...batch]
      .sort((a: any, b: any) => {
        const riskDelta = riskWeight(b.qualitative?.riskLevel) - riskWeight(a.qualitative?.riskLevel);
        if (riskDelta !== 0) return riskDelta;
        return (b.quantitative?.filesChanged ?? 0) - (a.quantitative?.filesChanged ?? 0);
      });

    return {
      batch: index + 1,
      contributions: batch.length,
      qualityDistribution: countBy(batch.map((metric: any) => metric.qualitative?.codeQuality)),
      riskDistribution: countBy(batch.map((metric: any) => metric.qualitative?.riskLevel)),
      typeDistribution: countBy(batch.map((metric: any) => metric.qualitative?.type)),
      representativeContributions: limitArray(representative, REPRESENTATIVE_BATCH_ITEMS).map((metric: any) => ({
        sha: metric.commitSha,
        author: metric.author ?? "unknown",
        message: metric.message ?? "",
        filesChanged: metric.quantitative?.filesChanged ?? 0,
        linesChanged: (metric.quantitative?.linesAdded ?? 0) + (metric.quantitative?.linesDeleted ?? 0),
        risk: metric.qualitative?.riskLevel ?? "unknown",
        quality: metric.qualitative?.codeQuality ?? "unknown",
        testingQuality: metric.qualitative?.testingQuality ?? "unknown",
      })),
    };
  });
}

function buildDeliveredFeatures(profile: any, projectProfile: any): string[] {
  return limitArray(
    (projectProfile?.featureTimeline ?? [])
      .filter((feature: any) => (feature.contributors ?? []).some((contributor: string) => contributorMatches(profile, contributor)))
      .map((feature: any) => feature.name ?? "")
      .filter(Boolean),
    5
  );
}

function buildKeyCommitReferences(profile: any, state: GraphState): string[] {
  const commitsBySha = new Map((state.commitsRaw ?? []).map((commit: any) => [commit.sha, commit]));
  const explicit = limitArray<string>(
    (profile.keyCommits ?? [])
      .map((sha: string) => commitsBySha.get(sha))
      .filter(Boolean)
      .map((commit: any) => summarizeCommitReference(commit)),
    5
  );
  if (explicit.length > 0) return explicit;

  return limitArray<string>(
    (state.keyContributionShas ?? [])
      .map((sha: string) => commitsBySha.get(sha))
      .filter((commit: any) => commit && contributorMatches(profile, commit.author))
      .map((commit: any) => summarizeCommitReference(commit)),
    5
  );
}

export function buildContributorSummaries(state: GraphState) {
  return limitArray(
    [...(state.contributorProfiles ?? [])].sort((a: any, b: any) => (b.codeQualityScore ?? 0) - (a.codeQualityScore ?? 0)),
    config.pipeline.stage4.maxContributorSummaries
  )
    .map((profile: any) => ({
      username: profile.displayName || profile.username || "unknown",
      role: profile.role || "unknown",
      score: profile.codeQualityScore ?? 0,
      highlights: profile.primaryFocus || (profile.strengths ?? []).slice(0, 2).join(", "),
      collaborationPattern: profile.collaborationPattern || "unknown",
      expertiseAreas: normalizeStringArray(profile.expertiseAreas, 5),
      strengths: normalizeStringArray(profile.strengths, 3),
      improvements: normalizeStringArray(profile.areasForImprovement, 3),
      activitySummary: limitArray(profile.activityPhases ?? [], 3)
        .map((phase: any) => firstNonEmpty([
          phase.period,
          phase.focus,
          phase.primaryContributionType,
        ]))
        .filter(Boolean)
        .join(" | "),
      deliveredFeatures: buildDeliveredFeatures(profile, state.projectProfile),
      keyCommits: buildKeyCommitReferences(profile, state),
      workedWith: normalizeStringArray(profile.workedWith, 5),
      sharedHotspots: normalizeStringArray(profile.sharedHotspots, 5),
    }));
}

export function buildProjectOverview(state: GraphState, existingOverview: any = {}) {
  const projectProfile = state.projectProfile as any;
  const timelineSummary = Array.isArray(projectProfile?.featureTimeline) && projectProfile.featureTimeline.length > 0
    ? limitArray(projectProfile.featureTimeline, config.pipeline.stage1.maxFeaturesInTimeline)
      .map((feature: any) => ({
        feature: feature.name ?? "",
        period: (feature.startDate ?? "").slice(0, 7) || feature.startCommit || (feature.endDate ?? "").slice(0, 7) || "",
        impact: feature.description || feature.impact || "",
        keyContributors: feature.contributors ?? [],
      }))
    : (existingOverview?.timelineSummary ?? []);

  return {
    ...existingOverview,
    name: projectProfile?.name || existingOverview?.name || "",
    purpose: projectProfile?.purpose || existingOverview?.purpose || "",
    techStack: Array.isArray(projectProfile?.techStack) && projectProfile.techStack.length > 0
      ? projectProfile.techStack
      : (existingOverview?.techStack ?? []),
    architecturePattern: projectProfile?.architecturePattern || existingOverview?.architecturePattern || "",
    collaborationSummary: projectProfile?.collaborationSummary || existingOverview?.collaborationSummary || "",
    collaborationEpisodes: Array.isArray(projectProfile?.collaborationEpisodes) && projectProfile.collaborationEpisodes.length > 0
      ? projectProfile.collaborationEpisodes.map((episode: any) => ({
        title: episode.title ?? "",
        period: episode.period ?? "",
        summary: episode.summary ?? "",
        contributors: normalizeStringArray(episode.contributors),
        areas: normalizeStringArray(episode.areas),
      }))
      : (existingOverview?.collaborationEpisodes ?? []),
    keyObservations: Array.isArray(projectProfile?.keyObservations) && projectProfile.keyObservations.length > 0
      ? projectProfile.keyObservations
      : (existingOverview?.keyObservations ?? []),
    repoStats: {
      ...(existingOverview?.repoStats ?? {}),
      ...(projectProfile?.repoStats ?? {}),
      totalCommits: projectProfile?.repoStats?.totalCommits ?? state.commitsRaw?.length ?? 0,
      totalContributors: projectProfile?.repoStats?.totalContributors ?? (state.preComputedMetrics as any)?.commitsPerAuthor?.length ?? 0,
    },
    developmentPhases: Array.isArray(projectProfile?.developmentPhases) && projectProfile.developmentPhases.length > 0
      ? limitArray(projectProfile.developmentPhases, config.pipeline.stage1.maxFeaturesInTimeline)
        .map((phase: any) => ({
          phase: phase.name ?? "",
          period: phase.period || phase.commitRange?.start || phase.commitRange?.end || "",
          summary: phase.description || "",
          keyContributors: normalizeStringArray(phase.keyContributors),
        }))
      : (existingOverview?.developmentPhases ?? []),
    timelineSummary,
  };
}

function findContributorTimeline(timelines: Record<string, any>, summary: any) {
  const needle = String(summary?.username ?? "").trim().toLowerCase();
  if (!needle) return undefined;

  for (const [key, tl] of Object.entries(timelines)) {
    if (key.trim().toLowerCase() === needle) return tl;
    if (String(tl?.displayName ?? "").trim().toLowerCase() === needle) return tl;
    if ((tl?.githubLogins ?? []).some((login: string) => String(login).trim().toLowerCase() === needle)) return tl;
  }

  return undefined;
}

export function normalizeReport(report: any, state: GraphState, now = new Date()) {
  const projectOverview = buildProjectOverview(state, report.projectOverview ?? {});
  const projectName = projectOverview.name || "Codebase";

  // Compute scorecards
  const projectScorecard = computeProjectScorecard(state);
  const contributorSummaries = buildContributorSummaries(state);

  // Add scorecard dimensions to each contributor summary
  const timelines = (state as any).collaboratorTimelines ?? {};
  const enrichedSummaries = contributorSummaries.map((summary: any) => {
    const tl = findContributorTimeline(timelines, summary);
    const cs = computeContributorScorecard(summary, tl);
    return { ...summary, timelineConfidence: tl?.confidence ?? "low", scorecard: cs };
  });

  return {
    ...report,
    title: report.title?.trim() || `${projectName} Codebase Review Report`,
    repository: state.repoUrl || report.repository || "",
    generatedAt: now.toISOString(),
    analysisDurationSeconds: Number.isFinite(Number(report.analysisDurationSeconds))
      ? Number(report.analysisDurationSeconds)
      : 0,
    projectOverview,
    aggregateMetrics: buildAggregateMetrics(state),
    projectScorecard: {
      overall: projectScorecard.overall,
      confidence: projectScorecard.confidence,
      dimensions: projectScorecard.dimensions,
      dimensionDetails: projectScorecard.dimensionDetails,
      methodology: "Composto deterministico: 20% qualidade tecnica, 20% testes, 20% seguranca, 15% arquitetura, 15% fluxo, 10% colaboracao",
    },
    keyFindings: limitArray(
      (report.keyFindings ?? [])
        .filter((finding: any) => finding?.title?.trim() && finding?.description?.trim()),
      config.pipeline.stage4.maxFindings
    ),
    recommendations: limitArray(
      (report.recommendations ?? [])
        .filter((recommendation: any) => recommendation?.action?.trim() && recommendation?.rationale?.trim()),
      config.pipeline.stage4.maxRecommendations
    ),
    contributorSummaries: enrichedSummaries,
    riskHeatmap: limitArray(
      (report.riskHeatmap ?? [])
        .filter((entry: any) => entry?.area?.trim()),
      config.crossReference.riskHeatmapSize
    ),
  };
}

function buildSynthesisContext(state: typeof ReviewerStateSchema.State): string {
  const pp = state.projectProfile as any;
  const metrics = state.contributionMetrics ?? [];
  const profiles = state.contributorProfiles ?? [];
  const pre = state.preComputedMetrics as any;
  const commits = state.commitsRaw ?? [];
  const aggregateMetrics = buildAggregateMetrics(state);
  const contributorBatches = buildContributorBatchSummaries(profiles);
  const contributorSummaries = buildContributorSummaries(state);
  const contributionBatches = buildContributionBatchSummaries(metrics);
  const riskHighlights = contributionBatches.flatMap((batch) => batch.representativeContributions)
    .filter((metric: any) => metric.risk === "high" || metric.risk === "critical");

  const arch = (state as any).architectureMetrics ?? {};
  const security = (state as any).securityFindings ?? [];
  const ownership = (state as any).areaOwnership ?? [];
  const handoffs = (state as any).handoffs ?? [];
  const collabMetrics = (state as any).collaborationMetrics ?? {};
  const timeBlocks = (state as any).timeBlocks ?? [];

  const sections = [
    `## Project Summary`,
    `Name: ${pp?.name ?? "unknown"}`,
    `Purpose: ${pp?.purpose ?? ""}`,
    `Stack: ${(pp?.techStack ?? []).join(", ")}`,
    `Architecture: ${pp?.architecturePattern ?? ""}`,
    `Contributors analyzed: ${profiles.length}`,
    `Contributions analyzed: ${metrics.length}`,
    `Total commits in history: ${commits.length}`,
    ``,
    `### Development Phases`,
    `${JSON.stringify(pp?.developmentPhases ?? [])}`,
    ``,
    `### Collaboration Summary`,
    `${pp?.collaborationSummary ?? ""}`,
    ``,
    `### Collaboration Episodes`,
    `${JSON.stringify(pp?.collaborationEpisodes ?? [])}`,
    ``,
    `### Project Observations`,
    `${JSON.stringify(pp?.keyObservations ?? [])}`,
    ``,
    `### Time Blocks`,
    `${JSON.stringify(timeBlocks.map((b: any) => ({ id: b.id, label: b.label, confidence: b.confidence, dateRange: b.dateRange, stats: b.stats })))}`,
    ``,
    `### Architecture Metrics`,
    `Pattern: ${arch.architecturePattern ?? "unknown"}`,
    `Coupling score: ${arch.couplingScore ?? "—"} / 100`,
    `Module count: ${arch.moduleCount ?? "—"}`,
    `Test ratio: ${arch.testRatio ?? "—"}%`,
    `Circular dependencies: ${(arch.circularDeps ?? []).join("; ")}`,
    ``,
    `### Security Findings (${security.length} issues)`,
    `${JSON.stringify(security.filter((s: any) => s.severity === "critical" || s.severity === "high").slice(0, 10))}`,
    ``,
    `### Area Ownership & Bus Factor`,
    `Critical areas (busFactor <= 1): ${ownership.filter((o: any) => o.riskLevel === "critical").length}`,
    `High risk areas (busFactor <= 2): ${ownership.filter((o: any) => o.riskLevel === "high").length}`,
    `${JSON.stringify(ownership.filter((o: any) => o.riskLevel === "critical" || o.riskLevel === "high").map((o: any) => ({ area: o.area, busFactor: o.busFactor, topAuthor: o.topContributors?.[0]?.author })))}`,
    ``,
    `### Handoffs Detected`,
    `${JSON.stringify(handoffs.filter((h: any) => h.confidence === "high" || h.confidence === "medium"))}`,
    ``,
    `### Collaboration Metrics`,
    `Bus factor areas: ${collabMetrics.busFactorAreas ?? "—"}`,
    `Handoff count: ${collabMetrics.handoffCount ?? 0}`,
    `Smooth handoff ratio: ${(collabMetrics.smoothHandoffRatio ?? 0) * 100}%`,
    `Solo contributor ratio: ${(collabMetrics.soloContributorRatio ?? 0) * 100}%`,
    ``,
    `### Aggregate Metrics from Analysis`,
    `${JSON.stringify(aggregateMetrics)}`,
    ``,
    `### Metric Scope Guidance`,
    `history* metrics refer to the full repository history. analyzed* metrics refer only to the deep-analyzed contribution sample.`,
    ``,
    `### Velocity (Commits per Month)`,
    `${JSON.stringify(pre?.commitsPerMonth ?? [])}`,
    ``,
    `### Top Churn Areas`,
    `${JSON.stringify(aggregateMetrics.topChurnAreas ?? [])}`,
    ``,
    `### Contributor Batch Summaries`,
    `${JSON.stringify(contributorBatches)}`,
    ``,
    `### Detailed Contributor Summaries`,
    `${JSON.stringify(contributorSummaries)}`,
    ``,
    `### Contribution Batch Summaries`,
    `${JSON.stringify(contributionBatches)}`,
    ``,
    `### Risk Highlights`,
    `${JSON.stringify(riskHighlights)}`,
  ];

  return joinSectionsWithinLimit(sections, config.pipeline.stage4.maxContextChars);
}

export const synthesizeReport: GraphNode<typeof ReviewerStateSchema.State> = async (state) => {
  const context = buildSynthesisContext(state);
  const report = await invokeStructured(ReportSchema, [
    { role: "system", content: SYNTHESIS_PROMPT },
    { role: "user", content: context },
  ]) as any;
  const normalizedReport = normalizeReport(report, state);

  const codeBlock = "```";
  const ps = normalizedReport.projectScorecard;
  const badge = (v: number) => v >= 80 ? "🟢" : v >= 60 ? "🟡" : v >= 40 ? "🟠" : "🔴";
  const confidenceCounts = (items: any[]) => items.reduce((acc: Record<string, number>, item: any) => {
    const key = String(item?.confidence ?? "medium");
    acc[key] = (acc[key] ?? 0) + 1;
    return acc;
  }, { high: 0, medium: 0, low: 0 });
  const findingsConfidence = confidenceCounts(normalizedReport.keyFindings ?? []);
  const recommendationsConfidence = confidenceCounts(normalizedReport.recommendations ?? []);
  const contributorTimelineConfidence = confidenceCounts((normalizedReport.contributorSummaries ?? []).map((c: any) => ({ confidence: c.timelineConfidence })));
  const contributorScoreConfidence = confidenceCounts((normalizedReport.contributorSummaries ?? []).map((c: any) => ({ confidence: c.scorecard?.confidence ?? "medium" })));
  const riskHeatmapConfidence = confidenceCounts((normalizedReport.riskHeatmap ?? []));

  const finalReportMd = [
    `# ${normalizedReport.title ?? "Codebase Review"}`,
    ``,
    `**Repository**: ${normalizedReport.repository ?? state.repoUrl}`,
    `**Generated**: ${normalizedReport.generatedAt ?? new Date().toISOString()}`,
    ``,
    `## Executive Summary`,
    normalizedReport.executiveSummary ?? "",
    ``,
    `## Confidence Summary`,
    `| Sinal | High | Medium | Low |`,
    `|---|---:|---:|---:|`,
    `| Findings | ${findingsConfidence.high} | ${findingsConfidence.medium} | ${findingsConfidence.low} |`,
    `| Recommendations | ${recommendationsConfidence.high} | ${recommendationsConfidence.medium} | ${recommendationsConfidence.low} |`,
    `| Contributor timelines | ${contributorTimelineConfidence.high} | ${contributorTimelineConfidence.medium} | ${contributorTimelineConfidence.low} |`,
    `| Contributor scorecards | ${contributorScoreConfidence.high} | ${contributorScoreConfidence.medium} | ${contributorScoreConfidence.low} |`,
    `| Risk heatmap | ${riskHeatmapConfidence.high} | ${riskHeatmapConfidence.medium} | ${riskHeatmapConfidence.low} |`,
    ``,
    `## Scorecard`,
    `### Projeto — Score Geral: **${ps?.overall ?? "—"}/100**`,
    `**Confiança**: ${ps?.confidence ?? "medium"}`,
    ``,
    `| Dimensao | Score | Confiança |`,
    `|---|---|---|`,
    ...[
      { label: "Qualidade Tecnica", key: "technical_quality", score: ps?.dimensions?.technical_quality },
      { label: "Testes e Confiabilidade", key: "testing_reliability", score: ps?.dimensions?.testing_reliability },
      { label: "Seguranca e Robustez", key: "security_robustness", score: ps?.dimensions?.security_robustness },
      { label: "Arquitetura e Manutenibilidade", key: "architecture", score: ps?.dimensions?.architecture },
      { label: "Fluxo de Desenvolvimento", key: "development_flow", score: ps?.dimensions?.development_flow },
      { label: "Colaboracao e Bus Factor", key: "collaboration", score: ps?.dimensions?.collaboration },
    ].map(({ label, key, score }: any) => {
      const detail = ps?.dimensionDetails?.[key];
      return `| ${badge(score)} ${label} | ${score}/100 | ${String(detail?.confidence ?? ps?.confidence ?? "medium")} |`;
    }),
    ``,
    `### Confiança Das Dimensoes`,
    `| Dimensao | Confianca |`,
    `|---|---|`,
    ...Object.entries(ps?.dimensionDetails ?? {}).map(([key, detail]: any) => `| ${detail?.label ?? key} | ${detail?.confidence ?? "medium"} |`),
    ``,
    `### Colaboradores`,
    ``,
    ...(normalizedReport.contributorSummaries ?? []).length > 0
      ? [
          `| Colaborador | Score Geral | Qualidade | Consistencia | Abrangencia | Colaboracao | Longevidade | Testes |`,
          `|---|---|---|---|---|---|---|---|`,
          ...(normalizedReport.contributorSummaries ?? []).map((c: any) => {
            const cs = c.scorecard?.dimensions ?? {};
            const cv = c.scorecard?.overall ?? c.score;
            return `| ${c.username} | ${badge(cv)} ${cv} | ${cs.code_quality ?? "—"} | ${cs.consistency ?? "—"} | ${cs.breadth_depth ?? "—"} | ${cs.collaboration ?? "—"} | ${cs.longevity ?? "—"} | ${cs.test_awareness ?? "—"} |`;
          }),
        ]
      : [],
    ``,
    `## Project Overview`,
    `**Name**: ${normalizedReport.projectOverview?.name ?? ""}`,
    `**Purpose**: ${normalizedReport.projectOverview?.purpose ?? ""}`,
    `**Tech Stack**: ${(normalizedReport.projectOverview?.techStack ?? []).join(", ")}`,
    `**Architecture**: ${normalizedReport.projectOverview?.architecturePattern ?? ""}`,
    normalizedReport.projectOverview?.collaborationSummary
      ? `**Collaboration Summary**: ${normalizedReport.projectOverview.collaborationSummary}`
      : "",
    ``,
    `## Collaboration And History`,
    `### Development Phases`,
    ...(normalizedReport.projectOverview?.developmentPhases ?? []).map(
      (phase: any) => `- **${phase.phase || "Unnamed phase"}** (${phase.period || "unknown period"}): ${phase.summary || "No summary"}${(phase.keyContributors ?? []).length ? ` [${phase.keyContributors.join(", ")}]` : ""}`
    ),
    ``,
    `### Feature Timeline`,
    ...(normalizedReport.projectOverview?.timelineSummary ?? []).map(
      (feature: any) => `- **${feature.feature || "Unnamed feature"}** (${feature.period || "unknown period"}): ${feature.impact || ""}${(feature.keyContributors ?? []).length ? ` [${feature.keyContributors.join(", ")}]` : ""}`
    ),
    ``,
    `### Collaboration Episodes`,
    ...(normalizedReport.projectOverview?.collaborationEpisodes ?? []).map(
      (episode: any) => `- **${episode.title || "Unnamed episode"}** (${episode.period || "unknown period"}): ${episode.summary || "No summary"}${(episode.contributors ?? []).length ? ` [${episode.contributors.join(", ")}]` : ""}${(episode.areas ?? []).length ? ` {${episode.areas.join(", ")}}` : ""}`
    ),
    ``,
    `### Key Observations`,
    ...(normalizedReport.projectOverview?.keyObservations ?? []).map((observation: string) => `- ${observation}`),
    ``,
    `## Collaborator Analysis`,
    ...(normalizedReport.contributorSummaries ?? []).map((contributor: any) => {
      const cs = contributor.scorecard?.dimensions ?? {};
      return [
        `### ${contributor.username}`,
        `Role: ${contributor.role}`,
        `Code quality score: ${contributor.score}`,
        `Timeline confidence: ${contributor.timelineConfidence ?? "low"}`,
        `Confidence: ${contributor.scorecard?.confidence ?? "medium"}`,
        contributor.highlights ? `Focus: ${contributor.highlights}` : "",
        contributor.collaborationPattern ? `Collaboration: ${contributor.collaborationPattern}` : "",
        contributor.activitySummary ? `Activity: ${contributor.activitySummary}` : "",
        (contributor.deliveredFeatures ?? []).length ? `Delivered features: ${(contributor.deliveredFeatures ?? []).join(", ")}` : "",
        (contributor.keyCommits ?? []).length ? `Key commits: ${(contributor.keyCommits ?? []).join("; ")}` : "",
        (contributor.workedWith ?? []).length ? `Worked with: ${(contributor.workedWith ?? []).join(", ")}` : "",
        (contributor.sharedHotspots ?? []).length ? `Shared hotspots: ${(contributor.sharedHotspots ?? []).join(", ")}` : "",
        (contributor.expertiseAreas ?? []).length ? `Expertise: ${(contributor.expertiseAreas ?? []).join(", ")}` : "",
        (contributor.strengths ?? []).length ? `Strengths: ${(contributor.strengths ?? []).join(", ")}` : "",
        (contributor.improvements ?? []).length ? `Improvements: ${(contributor.improvements ?? []).join(", ")}` : "",
        `Scorecard: ${badge(contributor.scorecard?.overall ?? contributor.score)} ${contributor.scorecard?.overall ?? contributor.score}/100 | Qualidade: ${cs.code_quality ?? "—"} | Consistencia: ${cs.consistency ?? "—"} | Abrangencia: ${cs.breadth_depth ?? "—"} | Colaboracao: ${cs.collaboration ?? "—"} | Longevidade: ${cs.longevity ?? "—"} | Testes: ${cs.test_awareness ?? "—"}`,
      ].filter(Boolean).join("\n");
    }),
    ``,
    `## Key Findings`,
    ...(normalizedReport.keyFindings ?? []).map(
      (f: any) => `### [${f.severity?.toUpperCase()} | ${String(f.confidence ?? "medium").toUpperCase()}] ${f.title}\n${f.description}\n${f.crossReference ?? ""}`
    ),
    ``,
    `## Recommendations`,
    ...(normalizedReport.recommendations ?? []).map(
      (r: any) => `### ${r.priority?.toUpperCase()} | ${String(r.confidence ?? "medium").toUpperCase()}: ${r.action}\n${r.rationale}\n> Impact: ${r.expectedImpact ?? ""}`
    ),
    ``,
    `## Risk Heatmap`,
    ...(normalizedReport.riskHeatmap ?? []).map(
      (entry: any) => `- **${entry.area}** (${entry.riskScore}) [${entry.confidence ?? "medium"}]: ${(entry.topFindings ?? []).join("; ")}${(entry.topContributors ?? []).length ? ` [${entry.topContributors.join(", ")}]` : ""}`
    ),
    ``,
    `## Metrics`,
    `Scope note: history* metrics use the full commit history. analyzed* metrics use only the deep-analyzed contribution sample. Legacy avg* aliases refer to the analyzed sample when available.`,
    codeBlock + `json\n${JSON.stringify(normalizedReport.aggregateMetrics ?? {}, null, 2)}\n` + codeBlock,
  ].join("\n\n");

  return { finalReportMd, finalReportJson: normalizedReport, progress: 1.0 };
};
