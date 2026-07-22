import { describe, it, expect } from "vitest";
import { partitionHistory, getPartitionGranularity } from "../partition.js";

describe("partitionHistory", () => {
  const commits = [
    { sha: "a", author: "alice", email: "a@t.com", date: "2024-01-05", message: "feat: x", filesChanged: 1, insertions: 10, deletions: 0, fileList: ["src/a.ts"] },
    { sha: "b", author: "alice", email: "a@t.com", date: "2024-02-10", message: "fix: y", filesChanged: 1, insertions: 5, deletions: 2, fileList: ["src/b.ts"] },
    { sha: "c", author: "bob", email: "b@t.com", date: "2024-06-15", message: "refactor: z", filesChanged: 2, insertions: 20, deletions: 10, fileList: ["src/a.ts", "src/b.ts"] },
  ];

  it("partitions by quarter by default for small repos", () => {
    const blocks = partitionHistory(commits, []);
    expect(blocks.length).toBeGreaterThanOrEqual(1);
    expect(blocks[0].type).toBe("temporal");
    expect(blocks[0].stats.totalCommits).toBeGreaterThan(0);
  });

  it("returns empty for no commits", () => {
    expect(partitionHistory([], [])).toEqual([]);
  });

  it("uses custom granularity", () => {
    const blocks = partitionHistory(commits, [], {}, "year");
    expect(blocks.length).toBe(1);
    expect(blocks[0].label).toBe("2024");
  });

  it("computes stats per block", () => {
    const blocks = partitionHistory(commits, [], {}, "semester");
    const first = blocks[0].stats;
    expect(first.totalCommits).toBe(3);
    expect(first.totalAuthors).toBe(2);
    expect(first.linesAdded).toBe(35);
    expect(blocks[0].confidence).toBe("medium");
  });
});

describe("getPartitionGranularity", () => {
  it("returns year for <= 50 commits", () => expect(getPartitionGranularity(30)).toBe("year"));
  it("returns semester for <= 200 commits", () => expect(getPartitionGranularity(100)).toBe("semester"));
  it("returns quarter for <= 500 commits", () => expect(getPartitionGranularity(300)).toBe("quarter"));
  it("returns month for > 500 commits", () => expect(getPartitionGranularity(1000)).toBe("month"));
});
