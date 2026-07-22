import type { CommitData } from "./git-client.js";
import type { AuthorIdentityMap, AuthorIdentity } from "./linker.js";
import { resolveCanonicalUsername } from "./linker.js";


export interface AreaOwnership {
  area: string;
  totalCommits: number;
  uniqueAuthors: number;
  busFactor: number;
  confidence: "high" | "medium" | "low";
  topContributors: {
    author: string;
    commitShare: number;
    isCritical: boolean;
  }[];
  riskLevel: "low" | "medium" | "high" | "critical";
}

function confidenceFromOwnership(totalCommits: number, uniqueAuthors: number): "high" | "medium" | "low" {
  if (totalCommits >= 12 && uniqueAuthors >= 3) return "high";
  if (totalCommits >= 5) return "medium";
  return "low";
}

export interface Handoff {
  area: string;
  fromAuthor: string;
  toAuthor: string;
  handoffDate: string;
  fromLastCommit: string;
  gapDays: number;
  handoffType: "smooth" | "abrupt" | "orphan";
  confidence: "high" | "medium" | "low";
}

export interface CollaborationMetrics {
  totalContributors: number;
  busFactorAreas: number;
  handoffCount: number;
  smoothHandoffRatio: number;
  ownershipConcentration: number;
  soloContributorRatio: number;
}

export function computeAreaOwnership(
  commits: CommitData[],
  authorIdentityMap: AuthorIdentityMap = {},
): AreaOwnership[] {
  const areaData = new Map<string, Map<string, number>>(); // area -> (author -> commits)

  for (const c of commits) {
    const canonical = resolveCanonicalUsername(c.author, c.email, authorIdentityMap);
    const areasSeen = new Set<string>();

    for (const f of c.fileList) {
      const area = bucketAreaLocal(f);
      if (areasSeen.has(area)) continue;
      areasSeen.add(area);

      if (!areaData.has(area)) areaData.set(area, new Map());
      const authorMap = areaData.get(area)!;
      authorMap.set(canonical, (authorMap.get(canonical) ?? 0) + 1);
    }
  }

  const result: AreaOwnership[] = [];
  for (const [area, authorMap] of areaData) {
    const totalCommits = [...authorMap.values()].reduce((s, v) => s + v, 0);
    const uniqueAuthors = authorMap.size;
    const sortedAuthors = [...authorMap.entries()].sort(([, a], [, b]) => b - a);

    // Bus factor: min N authors that sum >80%
    let cumulativeShare = 0;
    let busFactor = 0;
    for (const [, count] of sortedAuthors) {
      cumulativeShare += count;
      busFactor++;
      if (cumulativeShare / totalCommits > 0.8) break;
    }

    const topContributors = sortedAuthors.slice(0, 5).map(([author, count]) => {
      const share = count / totalCommits;
      // Check if removing this author leaves <50% coverage
      const remaining = [...authorMap.entries()]
        .filter(([a]) => a !== author)
        .reduce((s, [, c]) => s + c, 0);
      return {
        author,
        commitShare: Math.round(share * 100) / 100,
        isCritical: remaining / totalCommits < 0.5,
      };
    });

    const riskLevel = busFactor <= 1 ? "critical" : busFactor <= 2 ? "high" : busFactor <= 3 ? "medium" : "low";

    result.push({
      area,
      totalCommits,
      uniqueAuthors,
      busFactor,
      confidence: confidenceFromOwnership(totalCommits, uniqueAuthors),
      topContributors,
      riskLevel,
    });
  }

  return result.sort((a, b) => b.totalCommits - a.totalCommits);
}

function bucketAreaLocal(filePath: string): string {
  const parts = filePath.replace(/\\/g, "/").split("/");
  const top = parts[0] ?? "other";
  if (top === "src" || top === "packages" || top === "lib") return parts[1] ?? top;
  return top;
}

export function detectHandoffs(
  commits: CommitData[],
  areaOwnership: AreaOwnership[],
  authorIdentityMap: AuthorIdentityMap = {},
): Handoff[] {
  const handoffs: Handoff[] = [];

  for (const area of areaOwnership) {
    if (area.totalCommits < 5) continue;

    // Get commits in this area, sorted by date
    const areaCommits = commits
      .filter((c) => c.fileList.some((f) => bucketAreaLocal(f) === area.area))
      .sort((a, b) => a.date.localeCompare(b.date));

    if (areaCommits.length < 3) continue;

    // Split into windows (every 1/3 of history)
    const third = Math.floor(areaCommits.length / 3);
    const windows = [
      areaCommits.slice(0, third),
      areaCommits.slice(third, 2 * third),
      areaCommits.slice(2 * third),
    ];

    const windowAuthors = windows.map((w) => {
      const counts = new Map<string, number>();
      for (const c of w) {
        const canonical = resolveCanonicalUsername(c.author, c.email, authorIdentityMap);
        counts.set(canonical, (counts.get(canonical) ?? 0) + 1);
      }
      return [...counts.entries()].sort(([, a], [, b]) => b - a);
    });

    // Detect transitions
    for (let i = 0; i < windowAuthors.length - 1; i++) {
      const currentTop = windowAuthors[i]?.[0];
      const nextTop = windowAuthors[i + 1]?.[0];
      if (!currentTop || !nextTop) continue;
      if (currentTop[0] === nextTop[0]) continue;

      const fromAuthor = currentTop[0];
      const toAuthor = nextTop[0];

      const fromLastCommit = [...areaCommits]
        .reverse()
        .find((c) => resolveCanonicalUsername(c.author, c.email, authorIdentityMap) === fromAuthor);

      const toFirstCommit = areaCommits.find(
        (c) => resolveCanonicalUsername(c.author, c.email, authorIdentityMap) === toAuthor &&
          c.date > (fromLastCommit?.date ?? "")
      );

      if (!fromLastCommit || !toFirstCommit) continue;

      const gapMs = new Date(toFirstCommit.date).getTime() - new Date(fromLastCommit.date).getTime();
      const gapDays = Math.max(0, Math.round(gapMs / 86_400_000));

      const handoffType = gapDays < 30 ? "smooth" : gapDays < 90 ? "abrupt" : "orphan";
      const fromShare = currentTop[1] / area.totalCommits;
      const confidence = fromShare > 0.5 ? "high" : fromShare > 0.2 ? "medium" : "low";

      handoffs.push({
        area: area.area,
        fromAuthor,
        toAuthor,
        handoffDate: toFirstCommit.date,
        fromLastCommit: fromLastCommit.date,
        gapDays,
        handoffType,
        confidence,
      });
    }
  }

  return handoffs;
}

export function computeCollaborationMetrics(
  areaOwnership: AreaOwnership[],
  handoffs: Handoff[],
): CollaborationMetrics {
  const busFactorAreas = areaOwnership.filter((a) => a.riskLevel === "critical" || a.riskLevel === "high").length;
  const totalAreas = areaOwnership.length;
  const ownershipConcentration = totalAreas > 0
    ? Math.round((busFactorAreas / totalAreas) * 100)
    : 0;

  const totalContributors = new Set(areaOwnership.flatMap((a) => a.topContributors.map((c) => c.author))).size;

  const smoothHandoffs = handoffs.filter((h) => h.handoffType === "smooth").length;
  const smoothHandoffRatio = handoffs.length > 0 ? smoothHandoffs / handoffs.length : 0;

  const soloAreas = areaOwnership.filter((a) => a.busFactor <= 1);
  const soloContributorRatio = totalAreas > 0 ? soloAreas.length / totalAreas : 0;

  return {
    totalContributors,
    busFactorAreas,
    handoffCount: handoffs.length,
    smoothHandoffRatio: Math.round(smoothHandoffRatio * 100) / 100,
    ownershipConcentration,
    soloContributorRatio: Math.round(soloContributorRatio * 100) / 100,
  };
}
