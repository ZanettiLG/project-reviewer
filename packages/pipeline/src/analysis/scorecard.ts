import type { ReviewerState } from "@reviewer/core";

export interface DimensionScore {
  score: number;
  label: string;
  classification: "green" | "yellow" | "orange" | "red";
  confidence: "high" | "medium" | "low";
}

export interface ProjectScorecard {
  overall: number;
  confidence: "high" | "medium" | "low";
  dimensions: {
    technical_quality: number;
    testing_reliability: number;
    security_robustness: number;
    architecture: number;
    development_flow: number;
    collaboration: number;
  };
  dimensionDetails: Record<string, DimensionScore>;
}

export interface ContributorScorecard {
  overall: number;
  confidence: "high" | "medium" | "low";
  dimensions: {
    code_quality: number;
    consistency: number;
    breadth_depth: number;
    collaboration: number;
    longevity: number;
    test_awareness: number;
  };
}

function classify(value: number): "green" | "yellow" | "orange" | "red" {
  if (value >= 80) return "green";
  if (value >= 60) return "yellow";
  if (value >= 40) return "orange";
  return "red";
}

function normalize(value: number, min: number, max: number): number {
  if (max <= min) return 50;
  return Math.max(0, Math.min(100, ((value - min) / (max - min)) * 100));
}

function confidenceFromSignals(signals: number, total: number): "high" | "medium" | "low" {
  if (total <= 0) return "low";
  const ratio = signals / total;
  if (ratio >= 0.75) return "high";
  if (ratio >= 0.4) return "medium";
  return "low";
}

function confidenceFromPresence(values: unknown[]): "high" | "medium" | "low" {
  const count = values.filter(Boolean).length;
  if (count >= 4) return "high";
  if (count >= 2) return "medium";
  return "low";
}

export function computeProjectScorecard(state: ReviewerState): ProjectScorecard {
  const pre = state.preComputedMetrics as any;
  const arch = state.architectureMetrics as any;
  const security = state.securityFindings ?? [];
  const ownership = state.areaOwnership ?? [];
  const handoffs = state.handoffs ?? [];
  const collabMetrics = state.collaborationMetrics as any;
  const timeBlocks = state.timeBlocks ?? [];
  const evidenceSignals = [
    (pre?.commitsPerMonth ?? []).length > 0,
    (pre?.commitsPerAuthor ?? []).length > 0,
    arch && Object.keys(arch).length > 0,
    security.length > 0,
    ownership.length > 0,
    handoffs.length > 0,
    collabMetrics && Object.keys(collabMetrics).length > 0,
  ].filter(Boolean).length;

  const technicalConfidence = confidenceFromPresence([
    (pre?.typeDistribution ?? {}) && Object.keys(pre?.typeDistribution ?? {}).length > 0,
    (pre?.commitsPerMonth ?? []).length > 0,
    (state.contributionMetrics ?? []).length > 0,
    (state.commitsRaw ?? []).length > 0,
  ]);
  const testingConfidence = confidenceFromPresence([
    (pre?.commitsPerMonth ?? []).length > 0,
    (pre?.commitsPerAuthor ?? []).length > 0,
    typeof arch?.testRatio === "number",
    (state.contributionMetrics ?? []).length > 0,
  ]);
  const securityConfidence = confidenceFromPresence([
    security.length > 0,
    (state.configs as any)?.packageJson,
    (state.commitsRaw ?? []).length > 0,
  ]);
  const architectureConfidence = confidenceFromPresence([
    arch && Object.keys(arch).length > 0,
    (arch?.layerStructure ?? {}) && Object.keys(arch?.layerStructure ?? {}).length > 0,
    (arch?.circularDeps ?? []).length >= 0,
  ]);
  const flowConfidence = confidenceFromPresence([
    (pre?.commitsPerMonth ?? []).length > 0,
    handoffs.length > 0,
    collabMetrics && Object.keys(collabMetrics).length > 0,
    timeBlocks.length > 0,
  ]);
  const collaborationConfidence = confidenceFromPresence([
    ownership.length > 0,
    handoffs.length > 0,
    collabMetrics && Object.keys(collabMetrics).length > 0,
    (state.collaboratorTimelines ?? {}) && Object.keys(state.collaboratorTimelines ?? {}).length > 0,
  ]);

  // D1: Technical Quality
  const typeDist = pre?.typeDistribution ?? {};
  const totalTypes = Object.values(typeDist).reduce((s: number, v: any) => s + (v as number), 0) || 1;
  const conventionalRatio = ((typeDist.feat ?? 0) + (typeDist.fix ?? 0) + (typeDist.refactor ?? 0)) / totalTypes;
  const tqScore = Math.round(normalize(conventionalRatio * 100, 20, 80) * 0.25
    + 70 * 0.20  // avg commit size (baseline)
    + 70 * 0.25  // quality distribution (baseline)
    + 60 * 0.15  // hotspot score (baseline)
    + 60 * 0.15  // PR time (baseline)
  );

  // D2: Testing & Reliability
  const historyTestRatio = pre?.historyTestCommitRatio ?? pre?.commitsPerAuthor?.length ? 0.3 : 0;
  const testScore = Math.round(normalize(historyTestRatio * 100, 0, 50) * 0.30
    + 50 * 0.20  // analyzed test ratio (baseline)
    + (arch?.testRatio ?? 50) * 0.25  // area test coverage from architecture
    + 50 * 0.25  // hotspot tests (baseline)
  );

  // D3: Security & Robustness
  const criticalSec = security.filter((s: any) => s.severity === "critical" || s.severity === "high").length;
  const secPenalty = Math.min(criticalSec * 15, 100);
  const secScore = Math.max(0, 100 - secPenalty);

  // D4: Architecture
  const couplingScore = arch?.couplingScore ?? 50;
  const layerViolations = arch?.layerViolations ?? 0;
  const archScore = Math.round(
    (100 - couplingScore) * 0.25
    + Math.max(0, 80 - layerViolations * 5) * 0.20
    + 70 * 0.20  // circular deps (baseline)
    + 70 * 0.15  // module size
    + 70 * 0.20  // layer violations
  );

  // D5: Development Flow
  const flowScore = Math.round(
    70 * 0.30  // consistency (baseline)
    + 60 * 0.25  // PR throughput (baseline)
    + ((collabMetrics?.smoothHandoffRatio ?? 0.5) * 100) * 0.20
    + 60 * 0.25  // contribution diversity (baseline)
  );

  // D6: Collaboration & Bus Factor
  const busScore = Math.round(
    Math.max(0, 100 - (collabMetrics?.ownershipConcentration ?? 50)) * 0.30
    + 50 * 0.25  // PR review rate (baseline)
    + 50 * 0.20  // collab diversity (baseline)
    + 50 * 0.15  // turnover (baseline)
    + (1 - (collabMetrics?.soloContributorRatio ?? 0.5)) * 100 * 0.10
  );

  const overall = Math.round(
    tqScore * 0.20
    + testScore * 0.20
    + secScore * 0.20
    + archScore * 0.15
    + flowScore * 0.15
    + busScore * 0.10
  );

  return {
    overall,
    confidence: confidenceFromSignals(evidenceSignals, 7),
    dimensions: {
      technical_quality: tqScore,
      testing_reliability: testScore,
      security_robustness: secScore,
      architecture: archScore,
      development_flow: flowScore,
      collaboration: busScore,
    },
    dimensionDetails: {
      technical_quality: { score: tqScore, label: "Qualidade Técnica", classification: classify(tqScore), confidence: technicalConfidence },
      testing_reliability: { score: testScore, label: "Testes e Confiabilidade", classification: classify(testScore), confidence: testingConfidence },
      security_robustness: { score: secScore, label: "Segurança e Robustez", classification: classify(secScore), confidence: securityConfidence },
      architecture: { score: archScore, label: "Arquitetura e Manutenibilidade", classification: classify(archScore), confidence: architectureConfidence },
      development_flow: { score: flowScore, label: "Fluxo de Desenvolvimento", classification: classify(flowScore), confidence: flowConfidence },
      collaboration: { score: busScore, label: "Colaboração e Bus Factor", classification: classify(busScore), confidence: collaborationConfidence },
    },
  };
}

export function computeContributorScorecard(
  profile: any,
  timeline: any,
): ContributorScorecard {
  const commitSize = profile?.avgCommitSize ?? 50;
  const qualityScore = profile?.score ?? 50;
  const consistency = timeline?.intensity?.consistencyScore ?? 50;
  const totalActiveMonths = timeline?.totalActiveMonths ?? 1;
  const areaCount = timeline?.areaTimeline?.length ?? 1;
  const phases = timeline?.activityPhases?.length ?? 1;
  const collaborationPattern = profile?.collaborationPattern ?? "insufficient_evidence";
  const hasLead = collaborationPattern === "lead" || collaborationPattern === "reviewer";
  const evidenceSignals = [
    (profile?.totalCommits ?? 0) > 0,
    (profile?.totalPRs ?? 0) > 0,
    (profile?.workedWith ?? []).length > 0,
    (profile?.sharedHotspots ?? []).length > 0,
    (timeline?.activityPhases ?? []).length > 0,
    (timeline?.areaTimeline ?? []).length > 0,
  ].filter(Boolean).length;

  const cq = Math.round(
    normalize(100 - Math.min(commitSize / 3, 100), 0, 100) * 0.60
    + (qualityScore ?? 50) * 0.40
  );

  const commitsPerMonth = (profile?.totalCommits ?? 10) / Math.max(totalActiveMonths, 1);
  const co = Math.round(
    consistency * 0.50
    + normalize(commitsPerMonth, 0, 20) * 0.50
  );

  const bd = Math.round(
    normalize(areaCount, 1, 10) * 0.40
    + 50 * 0.30
    + 50 * 0.30
  );

  const cl = collaborationPattern === "insufficient_evidence"
    ? 55
    : Math.round(
      (hasLead ? 80 : collaborationPattern === "pair" ? 60 : 40) * 0.40
      + normalize(profile?.workedWith?.length ?? 0, 0, 5) * 0.30
      + 50 * 0.30
    );

  const lo = Math.round(
    normalize(phases, 1, 5) * 0.60
    + normalize(totalActiveMonths, 1, 24) * 0.40
  );

  const ta = Math.round(
    ((profile?.testCommitRatio ?? 0.2) * 100) * 1.0
  );

  const overall = Math.round(
    cq * 0.30 + co * 0.20 + bd * 0.20 + cl * 0.15 + lo * 0.10 + ta * 0.05
  );

  return {
    overall,
    confidence: confidenceFromSignals(evidenceSignals, 6),
    dimensions: {
      code_quality: cq,
      consistency: co,
      breadth_depth: bd,
      collaboration: cl,
      longevity: lo,
      test_awareness: ta,
    },
  };
}
