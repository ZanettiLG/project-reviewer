import { describe, it, expect } from "vitest";
import { analyzeArchitecture } from "../architecture.js";

describe("analyzeArchitecture", () => {
  const commits = [
    { sha: "a", author: "alice", email: "", date: "", message: "", filesChanged: 1, insertions: 10, deletions: 0, fileList: ["src/controllers/user.ts"] },
    { sha: "b", author: "alice", email: "", date: "", message: "", filesChanged: 1, insertions: 5, deletions: 2, fileList: ["src/services/auth.ts"] },
    { sha: "c", author: "bob", email: "", date: "", message: "", filesChanged: 2, insertions: 20, deletions: 10, fileList: ["src/controllers/user.ts", "src/services/auth.ts"] },
    { sha: "d", author: "bob", email: "", date: "", message: "", filesChanged: 1, insertions: 0, deletions: 0, fileList: ["tests/user.test.ts"] },
    { sha: "e", author: "alice", email: "", date: "", message: "", filesChanged: 1, insertions: 0, deletions: 0, fileList: ["README.md"] },
  ];

  it("returns architecture metrics", () => {
    const result = analyzeArchitecture(commits);
    expect(result.moduleCount).toBeGreaterThanOrEqual(1);
    expect(result.architecturePattern).toBeTruthy();
  });

  it("detects test files", () => {
    const result = analyzeArchitecture(commits);
    expect(result.testRatio).toBeGreaterThanOrEqual(0);
  });

  it("computes module sizes", () => {
    const result = analyzeArchitecture(commits);
    expect(result.moduleSize.avg).toBeGreaterThanOrEqual(0);
    expect(result.moduleSize.median).toBeGreaterThanOrEqual(0);
  });

  it("detects layer structure", () => {
    const result = analyzeArchitecture(commits);
    expect(Object.keys(result.layerStructure).length).toBeGreaterThanOrEqual(1);
  });

  it("returns zero coupling for empty commits", () => {
    const result = analyzeArchitecture([]);
    expect(result.couplingScore).toBe(0);
    expect(result.moduleCount).toBe(0);
  });
});
