import { defineConfig } from "vitest/config";
import path from "path";

export default defineConfig({
  test: {
    include: ["packages/*/src/**/*.test.ts"],
    globals: true,
    environment: "node",
    coverage: {
      provider: "v8",
      include: ["packages/*/src/**"],
      exclude: ["**/*.test.ts", "**/node_modules/**"],
    },
  },
  resolve: {
    alias: {
      "@reviewer/core": path.resolve(__dirname, "packages/core/src"),
      "@reviewer/pipeline": path.resolve(__dirname, "packages/pipeline/src"),
    },
  },
});
