import type { CommitData } from "./git-client.js";
import { limitArray } from "../limits.js";

export interface SecurityFinding {
  type: "cve" | "secret" | "sensitive_file" | "insecure_config" | "auth_gap" | "dependency_outdated";
  severity: "critical" | "high" | "medium" | "low";
  confidence: "high" | "medium" | "low";
  file: string;
  line?: number;
  description: string;
  evidence: string;
}

const SECRET_PATTERNS: { pattern: RegExp; type: string; severity: SecurityFinding["severity"] }[] = [
  { pattern: /(?:api[_-]?key|apikey|api[_-]?secret)\s*[:=]\s*['"][A-Za-z0-9_\-]{16,}['"]/i, type: "api_key", severity: "critical" },
  { pattern: /(?:sk-[A-Za-z0-9]{32,}|pk-[A-Za-z0-9]{32,})/, type: "openai_key", severity: "critical" },
  { pattern: /(?:ghp_|gho_|ghu_|ghs_|ghr_)[A-Za-z0-9_]{36,}/, type: "github_token", severity: "critical" },
  { pattern: /(?:AKIA[0-9A-Z]{16})/, type: "aws_key", severity: "critical" },
  { pattern: /(?:password|passwd|pwd)\s*[:=]\s*['"][^'"]{3,}['"]/i, type: "password", severity: "high" },
  { pattern: /(?:token|secret)\s*[:=]\s*['"][A-Za-z0-9_\-=]{16,}['"]/i, type: "token", severity: "high" },
  { pattern: /-----BEGIN (?:RSA |EC )?PRIVATE KEY-----/, type: "private_key", severity: "critical" },
  { pattern: /(?:ghr_|glpat-)[A-Za-z0-9_\-]{22,}/, type: "registry_token", severity: "critical" },
  { pattern: /mongodb(?:\+srv)?:\/\/[^@]+@/, type: "mongo_uri", severity: "high" },
  { pattern: /postgresql?:\/\/[^@]+@/, type: "postgres_uri", severity: "high" },
];

const SENSITIVE_FILE_PATTERNS = [
  /\.env$/i, /\.env\./i,
  /credentials\./i,
  /\.pem$/i, /\.key$/i, /\.cert$/i,
  /secrets\./i,
  /docker-compose.*\.yml$/i,
  /k8s.*\.yml$/i, /kubernetes.*\.yml$/i,
];

const INSECURE_CONFIG_PATTERNS: { pattern: RegExp; description: string; severity: SecurityFinding["severity"] }[] = [
  { pattern: /CORS.*\*/, description: "CORS wildcard allowed", severity: "high" },
  { pattern: /credentials:\s*true/, description: "Credentials included in requests", severity: "medium" },
  { pattern: /rejectUnauthorized:\s*false/, description: "TLS verification disabled", severity: "critical" },
  { pattern: /NODE_ENV=\s*development/, description: "Production running in dev mode", severity: "medium" },
  { pattern: /debug:\s*true/, description: "Debug mode enabled", severity: "low" },
  { pattern: /logLevel:\s*['"]debug['"]/, description: "Verbose logging may expose data", severity: "low" },
];

export function scanSecrets(commits: CommitData[]): SecurityFinding[] {
  const findings: SecurityFinding[] = [];
  const seen = new Set<string>();

  for (const c of commits) {
    for (let i = 0; i < c.fileList.length; i++) {
      const file = c.fileList[i];

      // Check sensitive file patterns
      if (SENSITIVE_FILE_PATTERNS.some((p) => p.test(file))) {
        const key = `sensitive:${file}`;
        if (!seen.has(key)) {
          seen.add(key);
            findings.push({
              type: "sensitive_file",
              severity: "high",
              confidence: "high",
              file,
              description: `Sensitive file committed: ${file}`,
              evidence: `Commit ${c.sha.slice(0, 8)} includes ${file}`,
          });
        }
      }

      // Check for secrets in diff
      if (c.diff) {
        const lines = c.diff.split("\n");
        for (let lineIdx = 0; lineIdx < lines.length; lineIdx++) {
          const line = lines[lineIdx];
          if (!line.startsWith("+")) continue; // only check added lines

          for (const sp of SECRET_PATTERNS) {
            const match = line.match(sp.pattern);
            if (match) {
              const key = `secret:${file}:${sp.type}:${c.sha.slice(0, 8)}`;
              if (!seen.has(key)) {
                seen.add(key);
                findings.push({
                  type: "secret",
                  severity: sp.severity,
                  confidence: "high",
                  file,
                  line: lineIdx + 1,
                  description: `Potential ${sp.type} exposed in ${file}`,
                  evidence: `Commit ${c.sha.slice(0, 8)}, line ${lineIdx + 1}: ${line.trim().slice(0, 80)}`,
                });
              }
            }
          }
        }
      }

      // Check for insecure configs
      if (c.diff) {
        const lines = c.diff.split("\n");
        for (let lineIdx = 0; lineIdx < lines.length; lineIdx++) {
          const line = lines[lineIdx];
          if (!line.startsWith("+")) continue;

          for (const ic of INSECURE_CONFIG_PATTERNS) {
            if (ic.pattern.test(line)) {
              const key = `insecure:${file}:${ic.description}:${c.sha.slice(0, 8)}`;
              if (!seen.has(key)) {
                seen.add(key);
                findings.push({
                  type: "insecure_config",
                  severity: ic.severity,
                  confidence: "high",
                  file,
                  line: lineIdx + 1,
                  description: ic.description,
                  evidence: `Commit ${c.sha.slice(0, 8)}: ${line.trim().slice(0, 80)}`,
                });
              }
            }
          }
        }
      }
    }
  }

  return findings;
}

export interface DependencyInfo {
  name: string;
  version: string;
  latest: string;
  severity: "critical" | "high" | "medium" | "low" | "none";
}

// OSV API batch query (https://api.osv.dev/v1/querybatch)
const OSV_BATCH_URL = "https://api.osv.dev/v1/querybatch";
const OSV_TIMEOUT_MS = 8_000;

function parseSemverFloor(version: string): string {
  // Strip leading range specifiers: ^, ~, >=, >, <=, <, =, * and whitespace
  return version.replace(/^[\^~>=<!* ]+/, "").split(" ")[0] ?? "";
}

function osvSeverityToLocal(vuln: any): SecurityFinding["severity"] {
  // Prefer database_specific.severity (GitHub Advisory style)
  const dbSev = (vuln?.database_specific?.severity ?? "").toUpperCase();
  if (dbSev === "CRITICAL") return "critical";
  if (dbSev === "HIGH") return "high";
  if (dbSev === "MODERATE" || dbSev === "MEDIUM") return "medium";
  if (dbSev === "LOW") return "low";

  // Fall back to CVSS v3 score range
  for (const s of (vuln?.severity ?? []) as any[]) {
    if (s?.type === "CVSS_V3" && typeof s?.score === "string") {
      const match = s.score.match(/\/AV:[^/]+\/AC:[^/]+\/PR:[^/]+\/UI:[^/]+\/S:[^/]+\/C:[^/]+\/I:[^/]+\/A:[^/]+/);
      // Parse numeric base score from CVSS string
      const baseScoreMatch = s.score.match(/CVSS:\d+\.\d+\/[^/]+\/([0-9.]+)$/);
      if (baseScoreMatch) {
        const score = parseFloat(baseScoreMatch[1] ?? "0");
        if (score >= 9.0) return "critical";
        if (score >= 7.0) return "high";
        if (score >= 4.0) return "medium";
        return "low";
      }
      void match;
    }
  }

  return "medium"; // safe default
}

async function queryOSV(
  queries: { package: { name: string; ecosystem: string }; version: string }[],
): Promise<{ name: string; version: string; vulns: any[] }[]> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), OSV_TIMEOUT_MS);
  try {
    const resp = await fetch(OSV_BATCH_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ queries }),
      signal: controller.signal,
    });
    if (!resp.ok) throw new Error(`OSV API ${resp.status}`);
    const data = await resp.json() as { results?: { vulns?: any[] }[] };
    return (data.results ?? []).map((r, i) => ({
      name: queries[i]?.package.name ?? "",
      version: queries[i]?.version ?? "",
      vulns: r.vulns ?? [],
    }));
  } finally {
    clearTimeout(timer);
  }
}

function scanDependenciesHeuristic(deps: Record<string, string>): SecurityFinding[] {
  const findings: SecurityFinding[] = [];
  for (const [name, version] of Object.entries(deps)) {
    const clean = parseSemverFloor(version);
    if (!clean || clean === "latest" || clean === "next") continue;
    const major = parseInt(clean.split(".")[0] ?? "0", 10);
    if (isNaN(major) || major < 0) continue;

    if (name === "lodash" && major < 4) {
      findings.push({ type: "cve", severity: "high", confidence: "medium", file: "package.json", description: `lodash@${clean} has known prototype pollution CVEs`, evidence: `CVE-2020-8203, CVE-2021-23337` });
    } else if (name === "axios" && major < 1) {
      findings.push({ type: "cve", severity: "high", confidence: "medium", file: "package.json", description: `axios@${clean} has known SSRF vulnerability`, evidence: `CVE-2023-45857` });
    } else if (name === "node-fetch" && major < 3) {
      findings.push({ type: "cve", severity: "high", confidence: "medium", file: "package.json", description: `node-fetch@${clean} has exposure through redirection`, evidence: `CVE-2022-0235` });
    } else if (name === "express" && major < 4) {
      findings.push({ type: "cve", severity: "medium", confidence: "medium", file: "package.json", description: `express@${clean} - consider upgrading to v4+`, evidence: `Multiple CVEs in express <4` });
    } else if (name === "jsonwebtoken" && major < 9) {
      findings.push({ type: "cve", severity: "high", confidence: "medium", file: "package.json", description: `jsonwebtoken@${clean} has known signature bypass`, evidence: `CVE-2022-23529` });
    } else if (name === "semver" && major < 7) {
      findings.push({ type: "cve", severity: "medium", confidence: "medium", file: "package.json", description: `semver@${clean} has known ReDoS vulnerability`, evidence: `CVE-2022-25883` });
    } else if (name === "moment" && major < 3) {
      findings.push({ type: "cve", severity: "medium", confidence: "low", file: "package.json", description: `moment@${clean} is deprecated, use a modern alternative`, evidence: `Moment.js is in maintenance mode` });
    } else if (name === "dotenv" && major < 16) {
      findings.push({ type: "cve", severity: "low", confidence: "low", file: "package.json", description: `dotenv@${clean} - consider upgrading`, evidence: `Early versions expose .env via prototype pollution` });
    } else if (name === "ioredis" && major < 5) {
      findings.push({ type: "cve", severity: "medium", confidence: "medium", file: "package.json", description: `ioredis@${clean} has known Lua sandbox escape`, evidence: `CVE-2023-41080` });
    } else if (name === "next" && major < 14) {
      findings.push({ type: "cve", severity: "high", confidence: "medium", file: "package.json", description: `next@${clean} has known SSRF and cache poisoning`, evidence: `CVE-2024-34351, CVE-2024-46982` });
    } else if (name === "prisma" && major < 5) {
      findings.push({ type: "cve", severity: "medium", confidence: "low", file: "package.json", description: `prisma@${clean} - consider upgrading to v5+`, evidence: `Earlier versions lack some security hardening` });
    }
  }
  return findings;
}

export async function scanDependencies(repoPath: string, configs: Record<string, unknown>): Promise<SecurityFinding[]> {
  const findings: SecurityFinding[] = [];
  const pkgJson = (configs as any)?.packageJson as Record<string, unknown> | undefined;
  if (!pkgJson?.dependencies && !pkgJson?.devDependencies) return findings;

  const deps: Record<string, string> = {
    ...(pkgJson.dependencies as Record<string, string> ?? {}),
    ...((pkgJson.devDependencies as Record<string, string>) ?? {}),
  };

  if (Object.keys(deps).length === 0) return findings;

  // Build OSV batch query — skip unpinned/wildcard versions
  const queries = Object.entries(deps)
    .map(([name, version]) => ({
      package: { name, ecosystem: "npm" },
      version: parseSemverFloor(version),
    }))
    .filter((q) => q.version && q.version !== "latest" && q.version !== "next" && /^\d/.test(q.version));

  if (queries.length > 0) {
    try {
      const results = await queryOSV(queries);
      const seen = new Set<string>();
      for (const { name, version, vulns } of results) {
        for (const vuln of vulns) {
          const id: string = vuln?.id ?? "";
          const key = `${name}:${id}`;
          if (seen.has(key)) continue;
          seen.add(key);
      const severity = osvSeverityToLocal(vuln);
          const summary: string = vuln?.summary ?? `${name}@${version} has a known vulnerability`;
          findings.push({
            type: "cve",
            severity,
            confidence: "high",
            file: "package.json",
            description: `${name}@${version}: ${summary}`,
            evidence: id,
          });
        }
      }
    } catch {
      // Network unavailable — fall back to hardcoded heuristics
      findings.push(...scanDependenciesHeuristic(deps));
    }
  } else {
    // No pinnable versions found, use heuristics
      findings.push(...scanDependenciesHeuristic(deps));
  }

  return limitArray(findings, 20);
}

export function computeSecurityScore(findings: SecurityFinding[]): number {
  if (findings.length === 0) return 100;
  let score = 100;
  for (const f of findings) {
    const penalty = f.severity === "critical" ? 25
      : f.severity === "high" ? 15
      : f.severity === "medium" ? 8
      : 3;
    score -= penalty;
  }
  return Math.max(0, score);
}
