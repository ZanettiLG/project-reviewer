import { config } from "@reviewer/core";
import type { CommitData } from "./git-client.js";
import type { AuthorIdentityMap } from "./linker.js";
import { resolveCanonicalUsername } from "./linker.js";
import { limitArray } from "../limits.js";
import { normalizeGitFilePath } from "../path-utils.js";

export interface PreComputedMetrics {
  commitsPerMonth: { month: string; count: number; linesAdded: number; linesDeleted: number }[];
  commitsPerAuthor: { username: string; commits: number; linesAdded: number; linesDeleted: number; files: string[] }[];
  prsPerAuthor: { username: string; prsAuthored: number; prsReviewed: number }[];
  fileChurn: { path: string; changes: number; authors: string[]; lastTouched: string }[];
  typeDistribution: Record<string, number>;
}

export function computePreMetrics(
  commits: CommitData[],
  prs: any[],
  authorIdentityMap: AuthorIdentityMap = {},
): PreComputedMetrics {
  // Commits per month
  const monthMap: Record<string, { count: number; added: number; deleted: number }> = {};
  for (const c of commits) {
    const month = c.date.slice(0, 7);
    if (!monthMap[month]) monthMap[month] = { count: 0, added: 0, deleted: 0 };
    monthMap[month].count += 1;
    monthMap[month].added += c.insertions;
    monthMap[month].deleted += c.deletions;
  }
  const commitsPerMonth = Object.entries(monthMap)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([month, data]) => ({
      month,
      count: data.count,
      linesAdded: data.added,
      linesDeleted: data.deleted,
    }));

  // Commits per author (grouped by canonical identity)
  const authorMap: Record<string, { commits: number; added: number; deleted: number; files: Set<string> }> = {};
  for (const c of commits) {
    const canonical = resolveCanonicalUsername(c.author, c.email, authorIdentityMap);
    if (!authorMap[canonical]) authorMap[canonical] = { commits: 0, added: 0, deleted: 0, files: new Set() };
    authorMap[canonical].commits += 1;
    authorMap[canonical].added += c.insertions;
    authorMap[canonical].deleted += c.deletions;
    for (const f of c.fileList) {
      const normalized = normalizeGitFilePath(f);
      if (normalized) authorMap[canonical].files.add(normalized);
    }
  }
  const commitsPerAuthor = Object.entries(authorMap)
    .sort(([, a], [, b]) => b.commits - a.commits)
    .map(([username, data]) => ({
      username,
      commits: data.commits,
      linesAdded: data.added,
      linesDeleted: data.deleted,
      files: [...data.files],
    }));

  // File churn
  const churnMap: Record<string, { changes: number; authors: Set<string>; lastTouched: string }> = {};
  for (const c of commits) {
    const canonical = resolveCanonicalUsername(c.author, c.email, authorIdentityMap);
    for (const f of c.fileList) {
      const normalized = normalizeGitFilePath(f);
      if (!normalized) continue;
      if (!churnMap[normalized]) churnMap[normalized] = { changes: 0, authors: new Set(), lastTouched: "" };
      churnMap[normalized].changes += 1;
      churnMap[normalized].authors.add(canonical);
      if (c.date > churnMap[normalized].lastTouched) churnMap[normalized].lastTouched = c.date;
    }
  }
  const rankedChurnEntries = Object.entries(churnMap)
    .sort(([, a], [, b]) => b.changes - a.changes);
  const fileChurn = limitArray(rankedChurnEntries, config.preMetrics.churnTopFiles)
    .map(([path, data]) => ({
      path,
      changes: data.changes,
      authors: [...data.authors],
      lastTouched: data.lastTouched,
    }));

  // Type distribution (heuristic)
  const typeDist: Record<string, number> = { feature: 0, fix: 0, refactor: 0, docs: 0, test: 0, chore: 0, other: 0 };
  for (const c of commits) {
    const msg = c.message.toLowerCase();
    if (msg.startsWith("feat")) typeDist.feature += 1;
    else if (msg.startsWith("fix")) typeDist.fix += 1;
    else if (msg.startsWith("refactor")) typeDist.refactor += 1;
    else if (msg.startsWith("docs")) typeDist.docs += 1;
    else if (msg.startsWith("test")) typeDist.test += 1;
    else if (msg.startsWith("chore")) typeDist.chore += 1;
    else typeDist.other += 1;
  }

  // PRs per author (grouped by canonical identity, using GitHub logins from PR data)
  const prActivityMap: Record<string, { authored: number; reviewed: number }> = {};
  function addPrActivity(login: string, type: "authored" | "reviewed") {
    if (!login || login === "unknown") return;
    const canonical = resolveCanonicalUsername(login, undefined, authorIdentityMap);
    if (!prActivityMap[canonical]) prActivityMap[canonical] = { authored: 0, reviewed: 0 };
    prActivityMap[canonical][type] += 1;
  }
  for (const pr of prs ?? []) {
    if (pr.author) addPrActivity(pr.author, "authored");
    for (const reviewer of pr.reviewers ?? []) {
      if (reviewer !== pr.author) addPrActivity(reviewer, "reviewed");
    }
  }
  const prsPerAuthor = Object.entries(prActivityMap)
    .sort(([, a], [, b]) => (b.authored + b.reviewed) - (a.authored + a.reviewed))
    .map(([username, data]) => ({
      username,
      prsAuthored: data.authored,
      prsReviewed: data.reviewed,
    }));

  return {
    commitsPerMonth,
    commitsPerAuthor: limitArray(commitsPerAuthor, config.preMetrics.topAuthors),
    prsPerAuthor,
    fileChurn,
    typeDistribution: typeDist,
  };
}
