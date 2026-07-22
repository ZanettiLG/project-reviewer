import type { CommitData } from "./git-client.js";
import { limitArray } from "../limits.js";

export interface ArchitectureMetrics {
  couplingScore: number;
  layerViolations: number;
  circularDeps: string[];
  moduleSize: {
    avg: number;
    median: number;
    outliers: string[];
  };
  testRatio: number;
  architecturePattern: string;
  moduleCount: number;
  layerStructure: Record<string, number>;
  confidence: "high" | "medium" | "low";
}

function confidenceFromArchitectureSignals(commits: CommitData[], moduleCount: number, layerViolations: number, circularDeps: string[]): "high" | "medium" | "low" {
  if (commits.length >= 20 && moduleCount >= 3 && (layerViolations > 0 || circularDeps.length > 0)) return "high";
  if (commits.length >= 5 || moduleCount > 0) return "medium";
  return "low";
}

const KNOWN_LAYER_PATTERNS: Record<string, string[]> = {
  "monolith": ["src/", "lib/", "app/"],
  "layered": ["controllers/", "services/", "repositories/", "middleware/"],
  "modular": ["modules/", "features/", "packages/"],
  "hexagonal": ["domain/", "application/", "infrastructure/", "interfaces/"],
  "clean-arch": ["entities/", "usecases/", "gateways/", "presenters/"],
};

function detectPattern(topDirs: string[]): string {
  for (const [pattern, markers] of Object.entries(KNOWN_LAYER_PATTERNS)) {
    if (markers.some((m) => topDirs.some((d) => d.includes(m)))) {
      return pattern;
    }
  }
  if (topDirs.some((d) => d === "packages" || d === "packages/")) return "monorepo";
  return "monolith";
}

function detectLayers(commits: CommitData[]): { name: string; files: string[] }[] {
  const dirMap = new Map<string, string[]>();
  for (const c of commits) {
    for (const f of c.fileList) {
      const parts = f.replace(/\\/g, "/").split("/");
      const layer = parts.length > 2 ? parts.slice(0, 2).join("/") : parts[0] || "root";
      if (!dirMap.has(layer)) dirMap.set(layer, []);
      dirMap.get(layer)!.push(f);
    }
  }
  return [...dirMap.entries()]
    .sort(([, a], [, b]) => b.length - a.length)
    .map(([name, files]) => ({ name, files }));
}

export function analyzeArchitecture(commits: CommitData[]): ArchitectureMetrics {
  const allFiles = new Set<string>();
  for (const c of commits) {
    for (const f of c.fileList) allFiles.add(f);
  }

  const files = [...allFiles];
  const topDirs = new Set<string>();
  for (const f of files) {
    const dir = f.replace(/\\/g, "/").split("/")[0] ?? "";
    if (dir) topDirs.add(dir);
  }

  // Module sizes
  const moduleSizes = new Map<string, number>();
  const testFiles = new Set<string>();
  let totalTestFiles = 0;

  for (const c of commits) {
    for (const f of c.fileList) {
      const base = f.replace(/\\/g, "/").split("/")[0] ?? "root";
      moduleSizes.set(base, (moduleSizes.get(base) ?? 0) + 1);

      if (c.fileList.some((cf: string) => /\.(test|spec)\.[jt]sx?$/.test(cf) || cf.includes("__tests__/") || cf.includes("/tests/"))) {
        if (!testFiles.has(c.sha)) {
          testFiles.add(c.sha);
        }
      }
    }
  }

  for (const c of commits) {
    for (const f of c.fileList) {
      if (/\.(test|spec)\.[jt]sx?$/.test(f) || f.includes("__tests__/") || f.includes("/tests/")) {
        totalTestFiles++;
      }
    }
  }

  const sizes = [...moduleSizes.values()].sort((a, b) => a - b);
  const avg = sizes.length > 0 ? Math.round(sizes.reduce((s, v) => s + v, 0) / sizes.length) : 0;
  const median = sizes.length > 0
    ? sizes.length % 2 === 0
      ? (sizes[sizes.length / 2 - 1] + sizes[sizes.length / 2]) / 2
      : sizes[Math.floor(sizes.length / 2)]
    : 0;

  // Outliers: modules with size > 2x median or < 0.5x median
  const outliers = [...moduleSizes.entries()]
    .filter(([, size]) => (median > 0 && (size > median * 2 || size < median * 0.5)))
    .map(([name]) => name);

  // Coupling score: how many files are in shared modules vs specialized
  const sharedModules = [...moduleSizes.entries()].filter(([, size]) => size > median * 1.5).length;
  const totalModules = moduleSizes.size;
  const couplingScore = totalModules > 0 ? Math.round((sharedModules / totalModules) * 100) : 0;

  // Layer violations: files in unexpected directories
  const layers = detectLayers(commits);
  let layerViolations = 0;
  const layerNames = new Set(layers.map((l) => l.name));
  for (const c of commits) {
    for (const f of c.fileList) {
      const parts = f.replace(/\\/g, "/").split("/");
      if (parts.length >= 3) {
        const parentLayer = parts.slice(0, 2).join("/");
        if (layerNames.has(parentLayer)) continue;
        // Check if file path violates typical layer structure
        const top = parts[0];
        if (top === "src" || top === "packages") {
          const sub = parts.slice(0, 2).join("/");
          if (!layerNames.has(sub)) layerViolations++;
        }
      }
    }
  }

  // Architecture pattern
  const architecturePattern = detectPattern([...topDirs]);

  // Test ratio
  const totalSourceCommits = commits.length;
  const testCommitRatio = totalSourceCommits > 0
    ? Math.round((testFiles.size / totalSourceCommits) * 100)
    : 0;

  // Layer structure
  const layerStructure: Record<string, number> = {};
  for (const l of layers) {
    layerStructure[l.name] = l.files.length;
  }

  // Detect circular deps (heuristic based on shared files between layers)
  const circularDeps: string[] = [];
  const layerNames_arr = layers.map((l) => l.name);
  for (let i = 0; i < layerNames_arr.length; i++) {
    for (let j = i + 1; j < layerNames_arr.length; j++) {
      const layerA = layers[i];
      const layerB = layers[j];
      const sharedFiles = layerA.files.filter((f) => layerB.files.includes(f));
      if (sharedFiles.length > 5) {
        circularDeps.push(`${layerA.name} <-> ${layerB.name} (${sharedFiles.length} shared files)`);
      }
    }
  }

  return {
    couplingScore,
    layerViolations: Math.min(layerViolations, 100),
    circularDeps: limitArray(circularDeps, 10),
    moduleSize: { avg, median, outliers: limitArray(outliers, 10) },
    testRatio: testCommitRatio,
    architecturePattern,
    moduleCount: totalModules,
    layerStructure: limitObjectKeys(layerStructure, 20),
    confidence: confidenceFromArchitectureSignals(commits, totalModules, layerViolations, circularDeps),
  };
}

function limitObjectKeys(obj: Record<string, number>, max: number): Record<string, number> {
  const entries = Object.entries(obj).sort(([, a], [, b]) => b - a);
  const result: Record<string, number> = {};
  for (const [k, v] of entries.slice(0, max)) result[k] = v;
  return result;
}
