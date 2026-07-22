import { config } from "@reviewer/core";
import { simpleGit } from "simple-git";
import { limitString, optionalMax } from "../limits.js";
import { normalizeGitFileList } from "../path-utils.js";

export interface CommitData {
  sha: string;
  author: string;
  email: string;
  date: string;
  message: string;
  filesChanged: number;
  insertions: number;
  deletions: number;
  fileList: string[];
  diff?: string;
}

export async function cloneRepo(url: string, branch: string): Promise<string> {
  const tmpDir = `/tmp/reviewer-${Date.now()}`;
  const git = simpleGit();
  const cloneArgs = ["--no-single-branch", "--branch", branch];
  const depth = optionalMax(config.git.cloneDepth);
  if (depth) cloneArgs.unshift("--depth", String(depth));
  await git.env("GIT_TERMINAL_PROMPT", "0").clone(url, tmpDir, cloneArgs);
  return tmpDir;
}

export async function getCommitLog(repoPath: string): Promise<CommitData[]> {
  const git = simpleGit(repoPath);
  const logArgs = ["--all", "--numstat"];
  const maxCommits = optionalMax(config.git.maxCommits);
  if (maxCommits) logArgs.push(`--max-count=${maxCommits}`);
  const log = await git.log(logArgs);
  return log.all.map((entry) => {
    const fileList = normalizeGitFileList((entry.diff?.files ?? []).map((f: any) =>
      typeof f === "string" ? f : f.file ?? ""
    ));

    return {
      sha: entry.hash,
      author: entry.author_name ?? "",
      email: entry.author_email ?? "",
      date: entry.date ?? "",
      message: entry.message ?? "",
      filesChanged: fileList.length,
      insertions: entry.diff?.insertions ?? 0,
      deletions: entry.diff?.deletions ?? 0,
      fileList,
    };
  });
}

export async function getDiff(repoPath: string, sha: string): Promise<string> {
  const git = simpleGit(repoPath);
  const diff = await git.show([sha, "--format="]);
  return limitString(diff, config.git.maxDiffChars);
}
