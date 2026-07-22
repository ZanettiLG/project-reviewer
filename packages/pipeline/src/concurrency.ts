import { isUnlimited } from "./limits.js";

export interface ConcurrencyOptions {
  concurrency?: number | null;
  delayMs?: number;
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function mapWithConcurrency<T, R>(
  items: T[],
  mapper: (item: T, index: number) => Promise<R>,
  options: ConcurrencyOptions = {}
): Promise<R[]> {
  if (items.length === 0) return [];

  const requestedConcurrency = options.concurrency ?? items.length;
  const concurrency = isUnlimited(requestedConcurrency)
    ? items.length
    : Math.max(1, Math.min(items.length, Math.floor(requestedConcurrency)));
  const delayMs = Math.max(0, options.delayMs ?? 0);
  const results = new Array<R>(items.length);

  let nextIndex = 0;
  let nextAllowedStart = Date.now();
  let schedule = Promise.resolve();

  async function reserveStart() {
    if (delayMs <= 0) return;

    const gate = schedule.then(async () => {
      const now = Date.now();
      const wait = Math.max(0, nextAllowedStart - now);
      if (wait > 0) await sleep(wait);
      nextAllowedStart = Date.now() + delayMs;
    });
    schedule = gate.catch(() => {});
    await gate;
  }

  async function worker() {
    while (true) {
      const currentIndex = nextIndex;
      nextIndex += 1;
      if (currentIndex >= items.length) return;

      await reserveStart();
      results[currentIndex] = await mapper(items[currentIndex], currentIndex);
    }
  }

  await Promise.all(Array.from({ length: concurrency }, () => worker()));
  return results;
}
