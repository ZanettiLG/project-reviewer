import { config } from "@reviewer/core";
import type { CommitData } from "./git-client.js";
import type { AuthorIdentityMap } from "./linker.js";
import { resolveCanonicalUsername } from "./linker.js";

export interface TimeBlock {
  id: string;
  label: string;
  type: "tag" | "temporal" | "volume";
  dateRange: { start: string; end: string };
  confidence: "high" | "medium" | "low";
  stats: {
    totalCommits: number;
    totalAuthors: number;
    totalFiles: number;
    linesAdded: number;
    linesDeleted: number;
  };
}

interface RawTag {
  name: string;
  date: string;
  sha: string;
}

function confidenceFromBlock(totalCommits: number, totalAuthors: number): "high" | "medium" | "low" {
  if (totalCommits >= 10 && totalAuthors >= 2) return "high";
  if (totalCommits >= 3) return "medium";
  return "low";
}

function getGranularityMonths(granularity: string): number {
  switch (granularity) {
    case "month": return 1;
    case "quarter": return 3;
    case "semester": return 6;
    case "year": return 12;
    default: return 3;
  }
}

function formatBlockDate(date: string, granularity: string): string {
  const d = new Date(date);
  const y = d.getFullYear();
  if (granularity === "year") return String(y);
  if (granularity === "month") return date.slice(0, 7);
  const m = d.getMonth();
  const months = getGranularityMonths(granularity);
  const blockStart = Math.floor(m / months) * months;
  return `${y}-${String(blockStart + 1).padStart(2, "0")}`;
}

function addMonths(dateStr: string, months: number): string {
  const d = new Date(dateStr);
  d.setMonth(d.getMonth() + months);
  return d.toISOString().slice(0, 10);
}

export function partitionHistory(
  commits: CommitData[],
  _tags: RawTag[],
  authorIdentityMap: AuthorIdentityMap = {},
  granularity?: string,
): TimeBlock[] {
  if (commits.length === 0) return [];

  const gran = granularity ?? config.preMetrics.timeSeriesGranularity;
  const sorted = [...commits].sort((a, b) => a.date.localeCompare(b.date));
  const firstDate = sorted[0].date;
  const lastDate = sorted[sorted.length - 1].date;

  const blocks: TimeBlock[] = [];
  const monthBlocks = getGranularityMonths(gran);

  // Build per-block data
  const blockMap = new Map<string, CommitData[]>();
  for (const c of sorted) {
    const blockKey = formatBlockDate(c.date, gran);
    if (!blockMap.has(blockKey)) blockMap.set(blockKey, []);
    blockMap.get(blockKey)!.push(c);
  }

  const sortedKeys = [...blockMap.keys()].sort();
  let blockIndex = 0;
  for (const key of sortedKeys) {
    const blockCommits = blockMap.get(key)!;
    const authors = new Set<string>();
    const files = new Set<string>();
    let added = 0;
    let deleted = 0;

    for (const c of blockCommits) {
      const canonical = resolveCanonicalUsername(c.author, c.email, authorIdentityMap);
      authors.add(canonical);
      for (const f of c.fileList) files.add(f);
      added += c.insertions;
      deleted += c.deletions;
    }

    const start = blockCommits[0].date;
    const end = blockCommits[blockCommits.length - 1].date;

    blocks.push({
      id: `block-${String(blockIndex + 1).padStart(3, "0")}`,
      label: key,
      type: "temporal",
      dateRange: { start, end },
      confidence: confidenceFromBlock(blockCommits.length, authors.size),
      stats: {
        totalCommits: blockCommits.length,
        totalAuthors: authors.size,
        totalFiles: files.size,
        linesAdded: added,
        linesDeleted: deleted,
      },
    });
    blockIndex++;
  }

  return blocks;
}

export function getPartitionGranularity(totalCommits: number): string {
  if (totalCommits <= 50) return "year";
  if (totalCommits <= 200) return "semester";
  if (totalCommits <= 500) return "quarter";
  return "month";
}
