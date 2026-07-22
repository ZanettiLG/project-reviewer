import { describe, expect, it } from "vitest";
import { mapWithConcurrency } from "../concurrency.js";

describe("mapWithConcurrency", () => {
  it("preserves input order", async () => {
    const result = await mapWithConcurrency(
      [3, 1, 2],
      async (value) => {
        await new Promise((resolve) => setTimeout(resolve, value * 5));
        return value * 10;
      },
      { concurrency: 3 }
    );

    expect(result).toEqual([30, 10, 20]);
  });

  it("respects the concurrency ceiling", async () => {
    let running = 0;
    let peak = 0;

    await mapWithConcurrency(
      [1, 2, 3, 4, 5],
      async (value) => {
        running += 1;
        peak = Math.max(peak, running);
        await new Promise((resolve) => setTimeout(resolve, value));
        running -= 1;
        return value;
      },
      { concurrency: 2 }
    );

    expect(peak).toBeLessThanOrEqual(2);
  });
});
