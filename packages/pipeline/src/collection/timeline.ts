import type { CommitData } from "./git-client.js";
import type { AuthorIdentityMap } from "./linker.js";
import type { TimeBlock } from "./partition.js";
import { resolveCanonicalUsername } from "./linker.js";
import { limitArray } from "../limits.js";

export interface CollaboratorPhase {
  id: string;
  label: string;
  period: string;
  dateRange: { start: string; end: string };
  commitCount: number;
  primaryContributionType: "feature" | "fix" | "refactor" | "review" | "docs";
  primaryAreas: string[];
  intensity: "high" | "medium" | "low";
  confidence: "high" | "medium" | "low";
}

export interface CollaboratorTimeline {
  canonicalUsername: string;
  displayName: string;
  emails: string[];
  githubLogins: string[];
  firstCommitDate: string;
  lastCommitDate: string;
  totalActiveDays: number;
  totalActiveMonths: number;
  commitsByBlock: {
    blockId: string;
    commitCount: number;
    linesAdded: number;
    linesDeleted: number;
    filesTouched: number;
    primaryAreas: string[];
    typeDistribution: Record<string, number>;
  }[];
  activityPhases: CollaboratorPhase[];
  areaTimeline: {
    area: string;
    firstTouched: string;
    lastTouched: string;
    totalCommits: number;
  }[];
  intensity: {
    peakMonth: { month: string; commits: number };
    avgCommitsPerActiveMonth: number;
    consistencyScore: number;
  };
  confidence: "high" | "medium" | "low";
}

function confidenceFromTimelineSignals(totalCommits: number, totalActiveMonths: number, phaseCount: number): "high" | "medium" | "low" {
  if (totalCommits >= 8 && totalActiveMonths >= 3 && phaseCount >= 2) return "high";
  if (totalCommits >= 3 || totalActiveMonths >= 2) return "medium";
  return "low";
}

function confidenceFromPhaseSignals(commitCount: number, areaCount: number): "high" | "medium" | "low" {
  if (commitCount >= 6 && areaCount >= 2) return "high";
  if (commitCount >= 2 || areaCount >= 1) return "medium";
  return "low";
}

function detectContributionType(msg: string): "feature" | "fix" | "refactor" | "review" | "docs" {
  const lower = msg.toLowerCase();
  if (lower.startsWith("feat")) return "feature";
  if (lower.startsWith("fix")) return "fix";
  if (lower.startsWith("refactor")) return "refactor";
  if (lower.startsWith("docs")) return "docs";
  if (lower.startsWith("review") || lower.startsWith("revise")) return "review";
  return "feature";
}

function detectPhases(
  commitsByMonth: Record<string, number>,
  areaByMonth: Record<string, string[]>,
): CollaboratorPhase[] {
  const months = Object.entries(commitsByMonth).sort(([a], [b]) => a.localeCompare(b));
  if (months.length === 0) return [];

  const phases: CollaboratorPhase[] = [];
  let currentStart = months[0][0];
  let currentCommits = 0;
  let currentTypes: Record<string, number> = {};
  let currentAreas = new Set<string>();
  let phaseIndex = 0;

  for (let i = 0; i < months.length; i++) {
    const [month, count] = months[i];
    const prevMonth = i > 0 ? months[i - 1] : null;

    // Detect phase break: >70% drop for 2+ consecutive months
    const isBreak = prevMonth && count < prevMonth[1] * 0.3;

    if (isBreak && currentCommits > 0) {
      const primaryType = Object.entries(currentTypes)
        .sort(([, a], [, b]) => b - a)[0]?.[0] as CollaboratorPhase["primaryContributionType"] ?? "feature";

      phases.push({
        id: `phase-${String(phaseIndex + 1).padStart(2, "0")}`,
        label: detectPhaseLabel(phaseIndex, currentCommits, currentTypes, currentAreas),
        period: `${currentStart} to ${prevMonth![0]}`,
        dateRange: { start: currentStart, end: prevMonth![0] },
        commitCount: currentCommits,
        primaryContributionType: primaryType,
        primaryAreas: [...currentAreas].slice(0, 3),
        intensity: currentCommits / (i > 0 ? i : 1) > 5 ? "high" : currentCommits / (i > 0 ? i : 1) > 2 ? "medium" : "low",
        confidence: confidenceFromPhaseSignals(currentCommits, currentAreas.size),
      });

      currentStart = month;
      currentCommits = 0;
      currentTypes = {};
      currentAreas = new Set();
      phaseIndex++;
    }

    currentCommits += count;
    currentTypes[detectContributionType(month)] = (currentTypes[detectContributionType(month)] ?? 0) + count;
    for (const area of areaByMonth[month] ?? []) {
      currentAreas.add(area);
    }
  }

  // Final phase
  if (currentCommits > 0) {
    const primaryType = Object.entries(currentTypes)
      .sort(([, a], [, b]) => b - a)[0]?.[0] as CollaboratorPhase["primaryContributionType"] ?? "feature";

    phases.push({
      id: `phase-${String(phaseIndex + 1).padStart(2, "0")}`,
      label: detectPhaseLabel(phaseIndex, currentCommits, currentTypes, currentAreas),
      period: `${currentStart} to ${months[months.length - 1][0]}`,
      dateRange: { start: currentStart, end: months[months.length - 1][0] },
      commitCount: currentCommits,
      primaryContributionType: primaryType,
      primaryAreas: [...currentAreas].slice(0, 3),
      intensity: currentCommits / months.length > 5 ? "high" : currentCommits / months.length > 2 ? "medium" : "low",
      confidence: confidenceFromPhaseSignals(currentCommits, currentAreas.size),
    });
  }

  return phases;
}

function detectPhaseLabel(
  index: number,
  commitCount: number,
  types: Record<string, number>,
  areas: Set<string>,
): string {
  if (index === 0 && commitCount < 10) return "Onboarding";
  const fixRatio = (types["fix"] ?? 0) / commitCount;
  const refactorRatio = (types["refactor"] ?? 0) / commitCount;
  if (fixRatio > 0.6) return "Maintenance";
  if (refactorRatio > 0.6) return "Refactoring";
  return "Active Development";
}

function bucketArea(filePath: string): string {
  const parts = filePath.replace(/\\/g, "/").split("/");
  const top = parts[0] ?? "other";
  if (top === "src" || top === "packages" || top === "lib") return parts[1] ?? top;
  return top;
}

export function buildCollaboratorTimeline(
  commits: CommitData[],
  blocks: TimeBlock[],
  authorIdentityMap: AuthorIdentityMap = {},
): Map<string, CollaboratorTimeline> {
  const timelineMap = new Map<string, CollaboratorTimeline>();

  // Group commits by canonical identity
  const identityCommits = new Map<string, CommitData[]>();
  for (const c of commits) {
    const canonical = resolveCanonicalUsername(c.author, c.email, authorIdentityMap);
    if (!identityCommits.has(canonical)) identityCommits.set(canonical, []);
    identityCommits.get(canonical)!.push(c);
  }

  for (const [canonical, contributorCommits] of identityCommits) {
    const identity = authorIdentityMap[canonical];

    const sorted = [...contributorCommits].sort((a, b) => a.date.localeCompare(b.date));
    const firstDate = sorted[0].date;
    const lastDate = sorted[sorted.length - 1].date;

    const firstMs = new Date(firstDate).getTime();
    const lastMs = new Date(lastDate).getTime();
    const activeDays = Math.max(1, Math.round((lastMs - firstMs) / 86_400_000));

    const commitMonths = new Set<string>();
    const commitsByMonth: Record<string, number> = {};
    const areaByMonth: Record<string, string[]> = {};
    const areaData = new Map<string, { firstTouched: string; lastTouched: string; totalCommits: number }>();

    for (const c of sorted) {
      const month = c.date.slice(0, 7);
      commitMonths.add(month);
      commitsByMonth[month] = (commitsByMonth[month] ?? 0) + 1;

      if (!areaByMonth[month]) areaByMonth[month] = [];
      for (const f of c.fileList) {
        const area = bucketArea(f);
        if (!areaByMonth[month].includes(area)) areaByMonth[month].push(area);

        const existing = areaData.get(area) ?? { firstTouched: c.date, lastTouched: c.date, totalCommits: 0 };
        existing.totalCommits += 1;
        if (c.date < existing.firstTouched) existing.firstTouched = c.date;
        if (c.date > existing.lastTouched) existing.lastTouched = c.date;
        areaData.set(area, existing);
      }
    }

    // Commits by block
    const commitsByBlock = blocks.map((block) => {
      const inBlock = sorted.filter((c) => c.date >= block.dateRange.start && c.date <= block.dateRange.end);
      const areas = new Set<string>();
      const typeDist: Record<string, number> = {};
      for (const c of inBlock) {
        const type = detectContributionType(c.message);
        typeDist[type] = (typeDist[type] ?? 0) + 1;
        for (const f of c.fileList) areas.add(bucketArea(f));
      }
      return {
        blockId: block.id,
        commitCount: inBlock.length,
        linesAdded: inBlock.reduce((s, c) => s + c.insertions, 0),
        linesDeleted: inBlock.reduce((s, c) => s + c.deletions, 0),
        filesTouched: new Set(inBlock.flatMap((c) => c.fileList)).size,
        primaryAreas: limitArray(
          [...areas].sort((a, b) => {
            const countA = inBlock.filter((c) => c.fileList.some((f) => bucketArea(f) === a)).length;
            const countB = inBlock.filter((c) => c.fileList.some((f) => bucketArea(f) === b)).length;
            return countB - countA;
          }),
          5,
        ),
        typeDistribution: typeDist,
      };
    });

    // Area timeline
    const areaTimeline = [...areaData.entries()]
      .sort(([, a], [, b]) => b.totalCommits - a.totalCommits)
      .map(([area, data]) => ({
        area,
        firstTouched: data.firstTouched,
        lastTouched: data.lastTouched,
        totalCommits: data.totalCommits,
      }));

    // Intensity
    const peakMonthEntry = Object.entries(commitsByMonth).sort(([, a], [, b]) => b - a)[0];
    const totalActiveMonths = commitMonths.size;
    const activityPhases = detectPhases(commitsByMonth, areaByMonth);

    const timeline: CollaboratorTimeline = {
      canonicalUsername: canonical,
      displayName: identity?.aliases?.[0] ?? canonical,
      emails: identity?.emails ?? [],
      githubLogins: identity?.githubLogins ?? [],
      firstCommitDate: firstDate,
      lastCommitDate: lastDate,
      totalActiveDays: activeDays,
      totalActiveMonths,
      commitsByBlock,
      activityPhases,
      areaTimeline: limitArray(areaTimeline, 10),
      intensity: {
        peakMonth: { month: peakMonthEntry?.[0] ?? "", commits: peakMonthEntry?.[1] ?? 0 },
        avgCommitsPerActiveMonth: totalActiveMonths > 0
          ? Math.round((contributorCommits.length / totalActiveMonths) * 10) / 10
          : 0,
        consistencyScore: totalActiveMonths > 0
          ? Math.round((totalActiveMonths / Math.max(1, Math.ceil(activeDays / 30))) * 100)
          : 0,
      },
      confidence: confidenceFromTimelineSignals(contributorCommits.length, totalActiveMonths, activityPhases.length),
    };

    timelineMap.set(canonical, timeline);
  }

  return timelineMap;
}
