import { describe, expect, it } from "vitest";
import { buildRankedContributionCandidates, resolveKeyContributionShas } from "../project.js";
import { mergeProjectProfiles } from "../project-history.js";

describe("buildRankedContributionCandidates", () => {
  it("returns ranked candidates from commit history", () => {
    const candidates = buildRankedContributionCandidates({
      commitsRaw: [
        {
          sha: "abc123",
          author: "alice",
          date: "2024-01-01T00:00:00Z",
          message: "feat: add auth",
          filesChanged: 10,
          insertions: 200,
          deletions: 10,
          fileList: ["src/auth.ts", "src/login.ts"],
        },
      ],
    } as any);

    expect(candidates).toEqual([
      {
        sha: "abc123",
        author: "alice",
        date: "2024-01-01T00:00:00Z",
        message: "feat: add auth",
        filesChanged: 10,
        insertions: 200,
        deletions: 10,
        topFiles: ["src/auth.ts", "src/login.ts"],
      },
    ]);
  });
});

describe("resolveKeyContributionShas", () => {
  const candidates = [
    {
      sha: "abc123def456",
      author: "alice",
      date: "2024-01-01T00:00:00Z",
      message: "feat: add auth",
      filesChanged: 10,
      insertions: 200,
      deletions: 10,
      topFiles: ["src/auth.ts"],
    },
    {
      sha: "fed654cba321",
      author: "bob",
      date: "2024-01-02T00:00:00Z",
      message: "fix: patch bug",
      filesChanged: 2,
      insertions: 20,
      deletions: 5,
      topFiles: ["src/bug.ts"],
    },
  ];

  it("matches exact SHAs returned by the model", () => {
    expect(resolveKeyContributionShas(["fed654cba321"], candidates)).toEqual([
      "fed654cba321",
    ]);
  });

  it("matches abbreviated SHAs returned by the model", () => {
    expect(resolveKeyContributionShas(["abc123"], candidates)).toEqual([
      "abc123def456",
    ]);
  });

  it("falls back to ranked candidates when the model returns nothing usable", () => {
    expect(resolveKeyContributionShas([], candidates)).toEqual([
      "abc123def456",
      "fed654cba321",
    ]);
  });
});

describe("mergeProjectProfiles", () => {
  it("preserves baseline fields when the history pass returns empty defaults", () => {
    const merged = mergeProjectProfiles(
      {
        name: "Reviewer",
        purpose: "Analyze repositories",
        techStack: ["TypeScript"],
        architecturePattern: "modular monolith",
        contributorsOfInterest: ["alice"],
        keyContributionShas: ["abc123"],
      },
      {
        name: "",
        purpose: "",
        techStack: [],
        architecturePattern: "",
        contributorsOfInterest: [],
        keyContributionShas: [],
      }
    );

    expect(merged).toMatchObject({
      name: "Reviewer",
      purpose: "Analyze repositories",
      techStack: ["TypeScript"],
      architecturePattern: "modular monolith",
      contributorsOfInterest: ["alice"],
      keyContributionShas: ["abc123"],
    });
  });

  it("accepts richer history details without dropping the baseline selection", () => {
    const merged = mergeProjectProfiles(
      {
        name: "Reviewer",
        contributorsOfInterest: ["alice"],
        keyContributionShas: ["abc123"],
      },
      {
        collaborationSummary: "Mostly specialized work with a maintainer handoff.",
        collaborationEpisodes: [{ title: "handoff", summary: "Alice passed mobile work to Bob" }],
        keyObservations: ["Testing improved after the refactor."],
        developmentPhases: [{ name: "Bootstrap", period: "2024-01", description: "Initial setup", keyContributors: ["alice"], commitRange: { start: "a", end: "b" } }],
      }
    );

    expect(merged).toMatchObject({
      name: "Reviewer",
      contributorsOfInterest: ["alice"],
      keyContributionShas: ["abc123"],
      collaborationSummary: "Mostly specialized work with a maintainer handoff.",
      keyObservations: ["Testing improved after the refactor."],
    });
    expect(merged.collaborationEpisodes).toHaveLength(1);
    expect(merged.developmentPhases).toHaveLength(1);
  });
});
