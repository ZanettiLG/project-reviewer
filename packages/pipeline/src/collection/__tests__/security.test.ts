import { describe, it, expect, vi, afterEach } from "vitest";
import { scanSecrets, scanDependencies, computeSecurityScore } from "../security.js";

describe("scanSecrets", () => {
  it("detects API keys in diff", () => {
    const commits = [{
      sha: "abc123", author: "alice", email: "a@t.com", date: "2024-01-05",
      message: "add config", filesChanged: 1, insertions: 10, deletions: 0,
      fileList: [".env"],
      diff: "+API_KEY=sk-ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrs\n+SECRET=abc\n-DEBUG=true",
    }];
    const findings = scanSecrets(commits);
    expect(findings.length).toBeGreaterThanOrEqual(1);
    expect(findings.some((f) => f.type === "secret")).toBe(true);
  });

  it("detects sensitive files", () => {
    const commits = [{
      sha: "def456", author: "bob", email: "b@t.com", date: "2024-01-10",
      message: "add env", filesChanged: 1, insertions: 0, deletions: 0,
      fileList: ["config/.env.production"],
      diff: "",
    }];
    const findings = scanSecrets(commits);
    expect(findings.some((f) => f.type === "sensitive_file")).toBe(true);
  });

  it("detects insecure configs", () => {
    const commits = [{
      sha: "ghi789", author: "alice", email: "a@t.com", date: "2024-02-01",
      message: "cors config", filesChanged: 1, insertions: 5, deletions: 0,
      fileList: ["src/config.ts"],
      diff: "+app.use(cors({ origin: '*' }))\n+rejectUnauthorized: false",
    }];
    const findings = scanSecrets(commits);
    expect(findings.some((f) => f.type === "insecure_config")).toBe(true);
  });

  it("returns empty for clean diffs", () => {
    const commits = [{
      sha: "clean", author: "alice", email: "", date: "", message: "clean commit",
      filesChanged: 1, insertions: 0, deletions: 0, fileList: ["src/app.ts"],
      diff: "+console.log('hello')\n-const x = 1",
    }];
    expect(scanSecrets(commits)).toEqual([]);
  });

  it("handles empty input", () => {
    expect(scanSecrets([])).toEqual([]);
  });
});

describe("computeSecurityScore", () => {
  it("returns 100 for no findings", () => expect(computeSecurityScore([])).toBe(100));
  it("penalizes critical findings", () => {
    const findings = [{ type: "secret" as const, severity: "critical" as const, confidence: "high" as const, file: ".env", description: "test", evidence: "test" }];
    expect(computeSecurityScore(findings)).toBe(75);
  });
  it("penalizes high findings", () => {
    const findings = [{ type: "sensitive_file" as const, severity: "high" as const, confidence: "high" as const, file: ".env", description: "test", evidence: "test" }];
    expect(computeSecurityScore(findings)).toBe(85);
  });
  it("accumulates penalties", () => {
    const findings = [
      { type: "secret" as const, severity: "critical" as const, confidence: "high" as const, file: "a", description: "t", evidence: "t" },
      { type: "secret" as const, severity: "critical" as const, confidence: "high" as const, file: "b", description: "t", evidence: "t" },
    ];
    expect(computeSecurityScore(findings)).toBe(50);
  });
  it("floors at 0", () => {
    const findings = Array.from({ length: 10 }, (_, i) => ({ type: "secret" as const, severity: "critical" as const, confidence: "high" as const, file: String(i), description: "t", evidence: "t" }));
    expect(computeSecurityScore(findings)).toBe(0);
  });
});

describe("scanDependencies", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("returns empty when no packageJson in configs", async () => {
    const result = await scanDependencies(".", {});
    expect(result).toEqual([]);
  });

  it("returns empty when packageJson has no deps", async () => {
    const result = await scanDependencies(".", { packageJson: {} });
    expect(result).toEqual([]);
  });

  it("queries OSV and maps vulns to findings", async () => {
    const mockVuln = {
      id: "GHSA-test-1234-5678",
      summary: "Prototype pollution in lodash",
      database_specific: { severity: "HIGH" },
    };
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ results: [{ vulns: [mockVuln] }] }),
    }));

    const configs = {
      packageJson: { dependencies: { lodash: "3.10.0" } },
    };
    const findings = await scanDependencies(".", configs);
    expect(findings.length).toBeGreaterThanOrEqual(1);
    expect(findings[0]?.type).toBe("cve");
    expect(findings[0]?.severity).toBe("high");
    expect(findings[0]?.evidence).toBe("GHSA-test-1234-5678");
  });

  it("falls back to heuristics when OSV returns non-ok response", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({
      ok: false,
      json: async () => ({}),
    }));

    const configs = {
      packageJson: { dependencies: { lodash: "3.10.0" } },
    };
    const findings = await scanDependencies(".", configs);
    expect(findings.some((f) => f.description.includes("lodash"))).toBe(true);
  });

  it("falls back to heuristics when fetch throws", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("network error")));

    const configs = {
      packageJson: { dependencies: { "node-fetch": "2.6.0" } },
    };
    const findings = await scanDependencies(".", configs);
    expect(findings.some((f) => f.description.includes("node-fetch"))).toBe(true);
  });

  it("returns no findings when OSV returns empty vulns", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ results: [{ vulns: [] }] }),
    }));

    const configs = {
      packageJson: { dependencies: { react: "18.2.0" } },
    };
    const findings = await scanDependencies(".", configs);
    expect(findings).toEqual([]);
  });

  it("deduplicates vulns for the same package+id", async () => {
    const vuln = { id: "GHSA-dup", summary: "dup", database_specific: { severity: "LOW" } };
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ results: [{ vulns: [vuln, vuln] }] }),
    }));

    const configs = {
      packageJson: { dependencies: { lodash: "3.0.0" } },
    };
    const findings = await scanDependencies(".", configs);
    const count = findings.filter((f) => f.evidence === "GHSA-dup").length;
    expect(count).toBe(1);
  });

  it("skips unpinned/wildcard versions for OSV query but still uses heuristics", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    const configs = {
      packageJson: { dependencies: { lodash: "latest", axios: "*" } },
    };
    await scanDependencies(".", configs);
    // No pinnable version — heuristics used, fetch not called
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("maps CVSS severity correctly: CRITICAL → critical", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        results: [{
          vulns: [{ id: "CVE-2099-0001", summary: "critical vuln", database_specific: { severity: "CRITICAL" } }],
        }],
      }),
    }));

    const findings = await scanDependencies(".", {
      packageJson: { dependencies: { express: "3.0.0" } },
    });
    expect(findings[0]?.severity).toBe("critical");
  });
});


describe("scanSecrets", () => {
  it("detects API keys in diff", () => {
    const commits = [{
      sha: "abc123", author: "alice", email: "a@t.com", date: "2024-01-05",
      message: "add config", filesChanged: 1, insertions: 10, deletions: 0,
      fileList: [".env"],
      diff: "+API_KEY=sk-ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrs\n+SECRET=abc\n-DEBUG=true",
    }];
    const findings = scanSecrets(commits);
    expect(findings.length).toBeGreaterThanOrEqual(1);
    expect(findings.some((f) => f.type === "secret")).toBe(true);
  });

  it("detects sensitive files", () => {
    const commits = [{
      sha: "def456", author: "bob", email: "b@t.com", date: "2024-01-10",
      message: "add env", filesChanged: 1, insertions: 0, deletions: 0,
      fileList: ["config/.env.production"],
      diff: "",
    }];
    const findings = scanSecrets(commits);
    expect(findings.some((f) => f.type === "sensitive_file")).toBe(true);
  });

  it("detects insecure configs", () => {
    const commits = [{
      sha: "ghi789", author: "alice", email: "a@t.com", date: "2024-02-01",
      message: "cors config", filesChanged: 1, insertions: 5, deletions: 0,
      fileList: ["src/config.ts"],
      diff: "+app.use(cors({ origin: '*' }))\n+rejectUnauthorized: false",
    }];
    const findings = scanSecrets(commits);
    expect(findings.some((f) => f.type === "insecure_config")).toBe(true);
  });

  it("returns empty for clean diffs", () => {
    const commits = [{
      sha: "clean", author: "alice", email: "", date: "", message: "clean commit",
      filesChanged: 1, insertions: 0, deletions: 0, fileList: ["src/app.ts"],
      diff: "+console.log('hello')\n-const x = 1",
    }];
    expect(scanSecrets(commits)).toEqual([]);
  });

  it("handles empty input", () => {
    expect(scanSecrets([])).toEqual([]);
  });
});

describe("computeSecurityScore", () => {
  it("returns 100 for no findings", () => expect(computeSecurityScore([])).toBe(100));
  it("penalizes critical findings", () => {
    const findings = [{ type: "secret" as const, severity: "critical" as const, confidence: "high" as const, file: ".env", description: "test", evidence: "test" }];
    expect(computeSecurityScore(findings)).toBe(75);
  });
  it("penalizes high findings", () => {
    const findings = [{ type: "sensitive_file" as const, severity: "high" as const, confidence: "high" as const, file: ".env", description: "test", evidence: "test" }];
    expect(computeSecurityScore(findings)).toBe(85);
  });
  it("accumulates penalties", () => {
    const findings = [
      { type: "secret" as const, severity: "critical" as const, confidence: "high" as const, file: "a", description: "t", evidence: "t" },
      { type: "secret" as const, severity: "critical" as const, confidence: "high" as const, file: "b", description: "t", evidence: "t" },
    ];
    expect(computeSecurityScore(findings)).toBe(50);
  });
  it("floors at 0", () => {
    const findings = Array.from({ length: 10 }, (_, i) => ({ type: "secret" as const, severity: "critical" as const, confidence: "high" as const, file: String(i), description: "t", evidence: "t" }));
    expect(computeSecurityScore(findings)).toBe(0);
  });
});
