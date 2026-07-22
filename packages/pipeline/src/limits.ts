export function isUnlimited(limit: number | null | undefined): boolean {
  return limit == null || !Number.isFinite(limit) || limit <= 0;
}

export function limitArray<T>(values: T[], limit: number | null | undefined): T[] {
  if (isUnlimited(limit)) return values;
  const normalized = typeof limit === "number" ? limit : 0;
  return values.slice(0, normalized);
}

export function limitArrayFromEnd<T>(values: T[], limit: number | null | undefined): T[] {
  if (isUnlimited(limit)) return values;
  const normalized = typeof limit === "number" ? limit : 0;
  return values.slice(-normalized);
}

export function limitString(value: string, limit: number | null | undefined): string {
  if (isUnlimited(limit)) return value;
  const normalized = typeof limit === "number" ? limit : 0;
  return value.slice(0, normalized);
}

export function optionalMax(limit: number | null | undefined): number | undefined {
  if (isUnlimited(limit)) return undefined;
  return typeof limit === "number" ? limit : undefined;
}

export function chunkArray<T>(values: T[], chunkSize: number): T[][] {
  if (values.length === 0) return [];
  if (!Number.isFinite(chunkSize) || chunkSize <= 0) return [values];

  const chunks: T[][] = [];
  for (let index = 0; index < values.length; index += chunkSize) {
    chunks.push(values.slice(index, index + chunkSize));
  }
  return chunks;
}
