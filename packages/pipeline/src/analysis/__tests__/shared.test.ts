import { describe, it, expect } from "vitest";
import { buildRawJsonMessages, extractJsonObject, extractTextContent } from "../shared.js";

describe("extractJsonObject", () => {
  it("parses plain JSON", () => {
    const result = extractJsonObject('{"key": "value"}');
    expect(result).toEqual({ key: "value" });
  });

  it("parses JSON from code fences", () => {
    const result = extractJsonObject('```json\n{"key": "value"}\n```');
    expect(result).toEqual({ key: "value" });
  });

  it("parses JSON from ``` fences without json tag", () => {
    const result = extractJsonObject('```\n{"key": "value"}\n```');
    expect(result).toEqual({ key: "value" });
  });

  it("extracts JSON from surrounding text", () => {
    const result = extractJsonObject('Here is the result: {"key": "value"} End.');
    expect(result).toEqual({ key: "value" });
  });

  it("throws on invalid input", () => {
    expect(() => extractJsonObject("not json at all")).toThrow(
      "Model did not return valid JSON object"
    );
  });
});

describe("extractTextContent", () => {
  it("returns string as-is", () => {
    const result = extractTextContent("hello");
    expect(result).toBe("hello");
  });

  it("extracts text from content blocks", () => {
    const result = extractTextContent([
      { type: "text", text: "hello " },
      { type: "text", text: "world" },
    ]);
    expect(result).toBe("hello \nworld");
  });

  it("returns empty string for unknown types", () => {
    const result = extractTextContent(42);
    expect(result).toBe("");
  });
});

describe("buildRawJsonMessages", () => {
  it("preserves the original system prompt when adding schema instructions", () => {
    const messages = buildRawJsonMessages(
      [
        { role: "system", content: "Original stage instructions" },
        { role: "user", content: "Stage context" },
      ],
      "Schema contract"
    );

    expect(messages).toEqual([
      {
        role: "system",
        content: "Original stage instructions\n\nSchema contract",
      },
      { role: "user", content: "Stage context" },
    ]);
  });

  it("prepends a system message when none exists", () => {
    const messages = buildRawJsonMessages(
      [{ role: "user", content: "Stage context" }],
      "Schema contract"
    );

    expect(messages).toEqual([
      { role: "system", content: "Schema contract" },
      { role: "user", content: "Stage context" },
    ]);
  });
});
