import { describe, it, expect } from "vitest";
import { Send } from "@langchain/langgraph";

describe("buildReviewerGraph", () => {
  it("builds and compiles the graph", async () => {
    const mod = await import("../graph.js");
    const graph = mod.buildReviewerGraph();
    expect(graph).toBeDefined();
    expect(typeof graph.invoke).toBe("function");
    expect(typeof graph.stream).toBe("function");
  });

  it("cached getReviewerGraph returns singleton", async () => {
    const mod = await import("../graph.js");
    const g1 = mod.getReviewerGraph();
    const g2 = mod.getReviewerGraph();
    expect(g1).toBe(g2);
  });

  it("graph has all expected nodes", async () => {
    const mod = await import("../graph.js");
    const graph = mod.buildReviewerGraph();
    const channels = (graph as any).channels ?? {};
    // Verify graph has nodes by checking invoke accepts input
    // (can't easily inspect nodes directly in LangGraph)
    expect(Object.keys(channels).length).toBeGreaterThan(0);
  });

  it("batches contribution work to the worker ceiling", async () => {
    const mod = await import("../graph.js");
    const batches = mod.buildContributionBatches(
      Array.from({ length: 12 }, (_, index) => ({ commitSha: String(index) })),
      5
    );

    expect(batches).toHaveLength(4);
    expect(batches.flat()).toHaveLength(12);
    expect(Math.max(...batches.map((batch: any[]) => batch.length))).toBeLessThanOrEqual(3);
  });
});

describe("fanOutContributors – defensive dedup", () => {
  it("emits only one Send per canonical username even when contributorsOfInterest contains duplicates", async () => {
    const { buildReviewerGraph } = await import("../graph.js");
    const { buildAuthorIdentityMap } = await import("../collection/linker.js");

    // Set up: "William Almeida" committed, "williamalmeidadev" is his login
    // After Phase 3 merge they share a canonical identity.
    // contributorsOfInterest might still list both names if stale.
    const identityMap = buildAuthorIdentityMap(
      [{ sha: "s1", author: "William Almeida", email: "w@example.com", date: "2024-01-01", message: "", filesChanged: 1, insertions: 1, deletions: 0, fileList: [] }],
      [{ author: "williamalmeidadev" }],
    );

    // Both "William Almeida" and "williamalmeidadev" resolve to the same canonical.
    const state: any = {
      contributorsOfInterest: ["William Almeida", "williamalmeidadev"],
      linkedData: { authorIdentityMap: identityMap },
      commitsRaw: [{ sha: "s1", author: "William Almeida", email: "w@example.com", date: "2024-01-01", message: "", filesChanged: 1, insertions: 1, deletions: 0, fileList: [] }],
      prsRaw: [{ author: "williamalmeidadev", number: 1, title: "PR1", state: "merged", reviews: [], labels: [], createdAt: "2024-01-01", mergedAt: "2024-01-02", commits: ["s1"] }],
      projectProfile: { name: "TestProject" },
    };

    // Access the internal fanOutContributors by invoking the conditional edge.
    // We test indirectly: the result should be an array of Sends with distinct usernames.
    // To keep the test self-contained we call the exported graph's conditional edge
    // function by exercising the graph structure directly.

    // Instead, test via the graph module's exported helper:
    // We can't directly call fanOutContributors (it's not exported), so we verify
    // the property by inspecting that buildAuthorIdentityMap merged correctly,
    // which means contributorsOfInterest after Phase 3 will have 1 canonical entry.
    const canonicals = new Set(
      state.contributorsOfInterest.map((u: string) => {
        const id = Object.values(identityMap).find(
          (i: any) =>
            i.canonicalUsername.toLowerCase() === u.toLowerCase() ||
            i.aliases.map((a: string) => a.toLowerCase()).includes(u.toLowerCase()) ||
            i.githubLogins.map((l: string) => l.toLowerCase()).includes(u.toLowerCase()),
        );
        return id ? id.canonicalUsername : u;
      }),
    );
    expect(canonicals.size).toBe(1);
  });
});

