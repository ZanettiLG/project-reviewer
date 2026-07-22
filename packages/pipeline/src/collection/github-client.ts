import { Octokit } from "@octokit/rest";
import { throttling } from "@octokit/plugin-throttling";
import { config } from "@reviewer/core";
import { mapWithConcurrency } from "../concurrency.js";
import { limitArray } from "../limits.js";

const MyOctokit = Octokit.plugin(throttling);
let _octokit: InstanceType<typeof MyOctokit> | null = null;

function getOctokit() {
  if (!_octokit) {
    _octokit = new MyOctokit({
      auth: config.github.token || undefined,
      log: {
        debug: () => {},
        info: () => {},
        warn: () => {},
        error: () => {},
      },
      throttle: {
        onRateLimit: (retryAfter: number, options: any) => {
          console.warn(`Rate limited. Retrying after ${retryAfter}s`);
          return options.request.retryCount < config.github.maxRetries;
        },
        onSecondaryRateLimit: () => false,
      },
    });
  }
  return _octokit;
}

function mapReviewState(state: string): string {
  switch (state) {
    case "approved": return "approved";
    case "changes_requested": return "changes_requested";
    case "commented": return "commented";
    case "dismissed": return "dismissed";
    case "pending": return "pending";
    default: return "commented";
  }
}

async function fetchPRReviews(
  octokit: InstanceType<typeof MyOctokit>,
  owner: string,
  repo: string,
  prNumber: number,
): Promise<{ reviews: any[]; reviewers: string[]; reviewStates: string[] }> {
  try {
    const reviews: any[] = [];
    const reviewers = new Set<string>();
    const reviewStates: string[] = [];

    const reviewIter = octokit.paginate.iterator(octokit.pulls.listReviews, {
      owner, repo, pull_number: prNumber, per_page: 100,
    });

    for await (const page of reviewIter) {
      for (const r of page.data) {
        const reviewer = r.user?.login ?? "unknown";
        const state = mapReviewState(r.state);

        reviews.push({
          reviewer,
          state,
          submittedAt: r.submitted_at ?? "",
        });

        reviewers.add(reviewer);
        reviewStates.push(state);
      }
    }

    return {
      reviews: limitArray(reviews, 20),
      reviewers: [...reviewers],
      reviewStates: limitArray(reviewStates, 20),
    };
  } catch {
    return { reviews: [], reviewers: [], reviewStates: [] };
  }
}

async function fetchPullRequests(
  octokit: InstanceType<typeof MyOctokit>,
  owner: string,
  repo: string,
) {
  const prs: any[] = [];
  const prIter = octokit.paginate.iterator(octokit.pulls.list, {
    owner, repo, state: "all", per_page: 100,
  });

  for await (const page of prIter) {
    for (const pr of page.data) {
      prs.push({
        number: pr.number,
        title: pr.title,
        author: pr.user?.login ?? "unknown",
        state: pr.state,
        createdAt: pr.created_at,
        mergedAt: pr.merged_at,
        labels: (pr.labels ?? []).map((l: any) => l.name),
      });
      if (config.github.maxPRs > 0 && prs.length >= config.github.maxPRs) break;
    }
    if (config.github.maxPRs > 0 && prs.length >= config.github.maxPRs) break;
  }

  // Fetch reviews for each PR in parallel with concurrency limit
  const maxReviewPRs = Math.min(prs.length, 50); // limit to avoid excessive API calls
  const reviewTargets = prs.slice(0, maxReviewPRs);

  const reviewResults = await mapWithConcurrency(
    reviewTargets,
    async (pr: any) => {
      const result = await fetchPRReviews(octokit, owner, repo, pr.number);
      return { number: pr.number, ...result };
    },
    {
      concurrency: config.concurrency.useSemaphore ? config.concurrency.maxWorkers : 5,
      delayMs: config.concurrency.dispatchDelayMs,
    },
  );

  // Merge review data into PRs
  const reviewMap = new Map(reviewResults.map((r) => [r.number, r]));
  for (const pr of prs) {
    const reviewData = reviewMap.get(pr.number);
    if (reviewData) {
      pr.reviews = reviewData.reviews;
      pr.reviewers = reviewData.reviewers;
      pr.reviewStates = reviewData.reviewStates;
    } else {
      pr.reviews = [];
      pr.reviewers = [];
      pr.reviewStates = [];
    }
  }

  return prs;
}

async function fetchIssues(octokit: InstanceType<typeof MyOctokit>, owner: string, repo: string) {
  const issues: any[] = [];
  const issueIter = octokit.paginate.iterator(octokit.issues.listForRepo, {
    owner, repo, state: "all", per_page: 100,
  });

  for await (const page of issueIter) {
    for (const issue of page.data) {
      if (issue.pull_request) continue;
      issues.push({
        number: issue.number,
        title: issue.title,
        author: issue.user?.login ?? "unknown",
        state: issue.state,
        labels: (issue.labels ?? []).map((l: any) => l.name),
        createdAt: issue.created_at,
        closedAt: issue.closed_at,
      });
      if (config.github.maxIssues > 0 && issues.length >= config.github.maxIssues) break;
    }
    if (config.github.maxIssues > 0 && issues.length >= config.github.maxIssues) break;
  }

  return issues;
}

async function fetchReadme(octokit: InstanceType<typeof MyOctokit>, owner: string, repo: string) {
  try {
    const { data } = await octokit.repos.getContent({ owner, repo, path: "README.md" });
    return Buffer.from((data as any).content, "base64").toString("utf-8");
  } catch {
    return "";
  }
}

export async function fetchRepoData(owner: string, repo: string) {
  const octokit = getOctokit();

  try {
    const [prs, issues, readme] = await Promise.all([
      fetchPullRequests(octokit, owner, repo),
      fetchIssues(octokit, owner, repo),
      fetchReadme(octokit, owner, repo),
    ]);

    return { prs, issues, readme };
  } catch (err: any) {
    console.warn("GitHub fetch warning:", err?.message ?? err);
    return { prs: [], issues: [], readme: "" };
  }
}
