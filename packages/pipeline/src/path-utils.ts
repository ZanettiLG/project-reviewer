export function normalizeGitFilePath(filePath: string): string {
  let normalized = String(filePath ?? "").trim();
  if (!normalized || normalized === "-") return "";

  normalized = normalized.replace(/^"+|"+$/g, "");

  if (normalized.includes(" => ")) {
    normalized = normalized.replace(/\{([^{}]*) => ([^{}]*)\}/g, "$2");
    if (normalized.includes(" => ")) {
      normalized = normalized.split(" => ").pop() ?? normalized;
    }
  }

  normalized = normalized.replace(/[{}]/g, "");
  normalized = normalized.replace(/^\.\//, "");
  normalized = normalized.replace(/\/+/g, "/");
  return normalized.trim();
}

export function normalizeGitFileList(files: string[]): string[] {
  return files
    .map((file) => normalizeGitFilePath(file))
    .filter(Boolean);
}

export function bucketArea(filePath: string): string {
  const normalized = normalizeGitFilePath(filePath);
  const parts = normalized.split("/").filter(Boolean);
  if (parts.length === 0) return "root";
  if (parts.length === 1) return /\./.test(parts[0]) ? "root" : parts[0];

  const [first, second] = parts;
  if (["backend", "frontend", "src", "packages", "apps", "services", "libs"].includes(first)) {
    return `${first}/${second}`;
  }

  return first;
}
