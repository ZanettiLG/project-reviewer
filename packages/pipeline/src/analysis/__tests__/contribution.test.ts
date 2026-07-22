import { describe, expect, it } from "vitest";
import { normalizeContributionMetric } from "../contribution.js";

describe("normalizeContributionMetric", () => {
  it("keeps deterministic commit fields from payload", () => {
    const normalized = normalizeContributionMetric(
      {
        commitSha: "wrong",
        author: "wrong",
        date: "wrong",
        message: "wrong",
        prNumber: 999,
        quantitative: { filesChanged: 1 },
        qualitative: { type: "fix" },
        agentAssisted: true,
        agentName: "copilot",
      },
      {
        commitSha: "abc123",
        commitData: {
          author: "alice",
          date: "2024-01-01T00:00:00Z",
          message: "feat: add auth",
        },
        prContext: { number: 42 },
        quantitative: { filesChanged: 10 },
        agentTrace: null,
      }
    );

    expect(normalized).toMatchObject({
      commitSha: "abc123",
      author: "alice",
      date: "2024-01-01T00:00:00Z",
      message: "feat: add auth",
      prNumber: 42,
      quantitative: { filesChanged: 10 },
      qualitative: { type: "fix" },
      agentAssisted: false,
      agentName: "",
    });
  });

  it("marks metrics as agent-assisted only when a linked trace exists", () => {
    const normalized = normalizeContributionMetric(
      { qualitative: { type: "feature" } },
      {
        commitSha: "abc123",
        commitData: {},
        prContext: null,
        quantitative: {},
        agentTrace: { agent: "copilot" },
      }
    );

    expect(normalized).toMatchObject({
      agentAssisted: true,
      agentName: "copilot",
    });
  });
});
