import { describe, it, expect, beforeEach, vi } from "vitest";

let gitInstance: Record<string, any>;

vi.mock("simple-git", () => {
  const inst = {
    env: vi.fn(),
    clone: vi.fn(),
    log: vi.fn(),
    show: vi.fn(),
  };
  inst.env.mockReturnValue(inst);
  gitInstance = inst;
  return { simpleGit: vi.fn(() => inst) };
});

describe("git-client", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  async function getGit() {
    await import("../git-client.js");
    return gitInstance;
  }

  describe("cloneRepo", () => {
    it("clones full history when cloneDepth is unlimited", async () => {
      const { cloneRepo } = await import("../git-client.js");
      await cloneRepo("https://github.com/org/repo", "main");
      const git = await getGit();

      expect(git.env).toHaveBeenCalledWith("GIT_TERMINAL_PROMPT", "0");
      expect(git.clone).toHaveBeenCalledWith(
        "https://github.com/org/repo",
        expect.stringMatching(/^\/tmp\/reviewer-/),
        ["--no-single-branch", "--branch", "main"],
      );
    });
  });

  describe("getCommitLog", () => {
    it("parses simple-git log output into CommitData", async () => {
      const git = await getGit();
      git.log.mockResolvedValue({
        all: [
          {
            hash: "abc123",
            author_name: "Alice",
            author_email: "alice@test.com",
            date: "2024-06-15T10:00:00.000Z",
            message: "feat: add login",
            diff: { files: ["src/login.ts", "src/auth.ts"], insertions: 50, deletions: 10 },
          },
        ],
      });

      const { getCommitLog } = await import("../git-client.js");
      const commits = await getCommitLog("/tmp/repo");

      expect(git.log).toHaveBeenCalledWith(["--all", "--numstat"]);
      expect(commits).toHaveLength(1);
      expect(commits[0].sha).toBe("abc123");
      expect(commits[0].author).toBe("Alice");
      expect(commits[0].filesChanged).toBe(2);
    });

    it("handles empty log", async () => {
      (await getGit()).log.mockResolvedValue({ all: [] });

      const { getCommitLog } = await import("../git-client.js");
      const commits = await getCommitLog("/tmp/repo");

      expect(commits).toEqual([]);
    });

    it("handles missing diff data", async () => {
      (await getGit()).log.mockResolvedValue({
        all: [{ hash: "abc", author_name: "Alice", author_email: "", date: "", message: "msg" }],
      });

      const { getCommitLog } = await import("../git-client.js");
      const commits = await getCommitLog("/tmp/repo");

      expect(commits[0].filesChanged).toBe(0);
      expect(commits[0].fileList).toEqual([]);
    });

    it("normalizes renamed file paths from git log output", async () => {
      (await getGit()).log.mockResolvedValue({
        all: [
          {
            hash: "abc123",
            author_name: "Alice",
            author_email: "alice@test.com",
            date: "2024-06-15T10:00:00.000Z",
            message: "refactor: move files",
            diff: {
              files: ["{assets => mobile}/app/home.dart", '"docs/old.md => documentation/new.md"'],
              insertions: 5,
              deletions: 1,
            },
          },
        ],
      });

      const { getCommitLog } = await import("../git-client.js");
      const commits = await getCommitLog("/tmp/repo");

      expect(commits[0].fileList).toEqual(["mobile/app/home.dart", "documentation/new.md"]);
      expect(commits[0].filesChanged).toBe(2);
    });
  });

  describe("getDiff", () => {
    it("returns diff output", async () => {
      (await getGit()).show.mockResolvedValue("diff --git a/src/a.ts b/src/a.ts\n@@ -1 +1 @@\n-old\n+new");

      const { getDiff } = await import("../git-client.js");
      const diff = await getDiff("/tmp/repo", "abc123");

      const git = await getGit();
      expect(git.show).toHaveBeenCalledWith(["abc123", "--format="]);
      expect(diff).toBe("diff --git a/src/a.ts b/src/a.ts\n@@ -1 +1 @@\n-old\n+new");
    });
  });
});
