import * as fs from "fs/promises";
import * as path from "path";

export interface ParsedConfigs {
  ci: { workflows: string };
  buildSystem: string;
  packageManager: string;
  linters: string[];
  hasDocker: boolean;
}

export async function parseConfigs(repoPath: string): Promise<ParsedConfigs> {
  const result: ParsedConfigs = {
    ci: { workflows: "" },
    buildSystem: "",
    packageManager: "",
    linters: [],
    hasDocker: false,
  };

  const files: Record<string, string> = {};
  async function read(filename: string) {
    try {
      files[filename] = await fs.readFile(path.join(repoPath, filename), "utf-8");
    } catch {}
  }

  await Promise.all([
    read("package.json"),
    read("pyproject.toml"),
    read("Cargo.toml"),
    read("go.mod"),
    read("Makefile"),
    read("Dockerfile"),
    read("docker-compose.yml"),
    read(".editorconfig"),
  ]);

  if (files["package.json"]) {
    try {
      const pkg = JSON.parse(files["package.json"]);
      result.buildSystem = "node";
      result.packageManager = pkg.packageManager ?? "npm";
      result.linters.push("eslint", "prettier");
    } catch {}
  }
  if (files["pyproject.toml"]) {
    result.buildSystem = "python";
    result.linters.push("ruff", "mypy");
  }
  if (files["Cargo.toml"]) result.buildSystem = "rust";
  if (files["go.mod"]) result.buildSystem = "go";
  if (files["Makefile"]) result.buildSystem ||= "make";
  if (files["Dockerfile"] || files["docker-compose.yml"]) result.hasDocker = true;

  // CI detection
  try {
    const workflows = await fs.readdir(path.join(repoPath, ".github/workflows"));
    result.ci.workflows = workflows.join(", ");
  } catch {}

  result.linters = [...new Set(result.linters)];
  return result;
}
