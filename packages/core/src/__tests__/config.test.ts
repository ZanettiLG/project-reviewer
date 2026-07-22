import { describe, it, expect } from "vitest";
import { config } from "../config.js";

describe("config", () => {
  it("has expected structure", () => {
    expect(config).toHaveProperty("llm");
    expect(config).toHaveProperty("classifier");
    expect(config).toHaveProperty("server");
    expect(config).toHaveProperty("pipeline");
    expect(config).toHaveProperty("retry");
    expect(config).toHaveProperty("github");

    expect(config.llm).toHaveProperty("provider");
    expect(config.llm).toHaveProperty("model");
    expect(config.llm).toHaveProperty("baseURL");
    expect(config.llm).toHaveProperty("temperature");
    expect(config.llm).toHaveProperty("maxTokens");
    expect(config.llm).toHaveProperty("useStructuredOutput");
    expect(config.llm).toHaveProperty("structuredOutputMethod");

    expect(config.classifier).toHaveProperty("weights");
    expect(config.classifier).toHaveProperty("maxDeepAnalysis");
    expect(config.classifier).toHaveProperty("skipPrefixes");

    expect(config.server).toHaveProperty("port");
    expect(config.server).toHaveProperty("corsOrigins");

    expect(config.pipeline).toHaveProperty("stage1");
    expect(config.pipeline).toHaveProperty("stage2");
    expect(config.pipeline).toHaveProperty("stage3");
    expect(config.pipeline).toHaveProperty("stage4");
  });

  it("has valid LLM config values", () => {
    expect(config.llm.temperature).toBeGreaterThanOrEqual(0);
    expect(config.llm.temperature).toBeLessThanOrEqual(1);
    expect(config.llm.maxTokens).toBeGreaterThanOrEqual(0);
    expect(config.llm.timeoutMs).toBeGreaterThan(0);
  });

  it("has classifier weights that sum to a plausible scoring range", () => {
    const w = config.classifier.weights;
    const weightSum = Object.values(w).reduce((a: number, b: number) => a + b, 0);
    expect(weightSum).toBeGreaterThan(0);
    expect(config.classifier.maxDeepAnalysis).toBeGreaterThanOrEqual(0);
  });

  it("has valid server config", () => {
    expect(config.server.port).toBeGreaterThan(0);
    expect(config.server.port).toBeLessThan(65536);
    expect(Array.isArray(config.server.corsOrigins)).toBe(true);
    expect(config.server.maxStoredReviews).toBeGreaterThan(0);
  });

  it("has valid retry configuration", () => {
    expect(config.retry.nodes.collectData.maxAttempts).toBeGreaterThan(0);
    expect(config.retry.nodes.analyzeProject.maxAttempts).toBeGreaterThanOrEqual(1);
    expect(config.retry.nodes.synthesizeReport.maxAttempts).toBeGreaterThanOrEqual(1);
  });

  it("has valid stage limits", () => {
    expect(config.pipeline.stage1.maxReadmeChars).toBeGreaterThanOrEqual(0);
    expect(config.pipeline.stage4.maxContributorSummaries).toBeGreaterThanOrEqual(0);
    expect(config.pipeline.stage4.maxTopContributions).toBeGreaterThanOrEqual(0);
    expect(config.pipeline.stage4.maxFindings).toBeGreaterThanOrEqual(0);
  });
});
