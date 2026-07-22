import { config } from "@reviewer/core";
import { ChatOpenAI } from "@langchain/openai";
import { z } from "zod";
import { optionalMax } from "../limits.js";

export function extractTextContent(content: unknown): string {
  if (typeof content === "string") return content;
  if (Array.isArray(content)) {
    return content
      .map((part: any) => (typeof part?.text === "string" ? part.text : ""))
      .join("\n");
  }
  return "";
}

export function extractJsonObject(text: string): unknown {
  const trimmed = text.trim();
  try {
    return JSON.parse(trimmed);
  } catch {}

  const codeFenceMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (codeFenceMatch?.[1]) {
    return JSON.parse(codeFenceMatch[1].trim());
  }

  const firstBrace = trimmed.indexOf("{");
  const lastBrace = trimmed.lastIndexOf("}");
  if (firstBrace >= 0 && lastBrace > firstBrace) {
    return JSON.parse(trimmed.slice(firstBrace, lastBrace + 1));
  }

  throw new Error("Model did not return valid JSON object");
}

async function requestRawJson(
  model: ChatOpenAI,
  messages: Array<{ role: "system" | "user"; content: string }>
): Promise<unknown> {
  const raw = await model.invoke(messages as any);
  const text = extractTextContent((raw as any).content);
  return extractJsonObject(text);
}

export function buildRawJsonMessages(
  messages: Array<{ role: "system" | "user"; content: string }>,
  schemaInstruction: string
): Array<{ role: "system" | "user"; content: string }> {
  if (messages.length === 0) {
    return [{ role: "system", content: schemaInstruction }];
  }

  const [first, ...rest] = messages;
  if (first.role === "system") {
    return [{
      ...first,
      content: `${first.content}\n\n${schemaInstruction}`,
    }, ...rest];
  }

  return [{ role: "system", content: schemaInstruction }, ...messages];
}

/** Converts a Zod schema to a human-readable description of the expected JSON shape. */
function describeSchema(schema: z.ZodTypeAny, indent = ""): string {
  if (schema instanceof z.ZodObject) {
    const shape = schema.shape as Record<string, z.ZodTypeAny>;
    const lines = Object.entries(shape).map(([key, val]) => {
      const desc = describeSchema(val, indent + "  ");
      const isOptional = val.isOptional() || val instanceof z.ZodDefault || val instanceof z.ZodCatch;
      return `${indent}  "${key}"${isOptional ? "?" : ""}: ${desc}`;
    });
    return `{\n${lines.join(",\n")}\n${indent}}`;
  }
  if (schema instanceof z.ZodArray) {
    return `${describeSchema(schema.element, indent)}[]`;
  }
  if (schema instanceof z.ZodEnum) {
    return schema.options.map(String).join(" | ");
  }
  if (schema instanceof z.ZodString) return "string";
  if (schema instanceof z.ZodNumber) return "number";
  if (schema instanceof z.ZodBoolean) return "boolean";
  if (schema instanceof z.ZodNullable) return `${describeSchema(schema.unwrap(), indent)} | null`;
  if (schema instanceof z.ZodOptional) return `${describeSchema(schema.unwrap(), indent)} (optional)`;
  if (schema instanceof z.ZodDefault) return `${describeSchema(schema._def?.innerType ?? schema.removeDefault(), indent)} (default)`;
  if (schema instanceof z.ZodCatch) return `${describeSchema(schema._def?.innerType ?? z.string(), indent)} (default)`;
  if (schema instanceof z.ZodRecord) return `Record<string, ${describeSchema((schema as any).valueType, indent)}>`;
  if (schema instanceof z.ZodUnion) {
    return schema.options.map((o: z.ZodTypeAny) => describeSchema(o, indent)).join(" | ");
  }
  if (schema instanceof z.ZodEffects) return describeSchema(schema.innerType(), indent);
  return "unknown";
}

export function createStructuredModel(responseSchema: unknown) {
  const model = new ChatOpenAI({
    model: config.llm.model,
    configuration: {
      baseURL: config.llm.baseURL,
      apiKey:
        config.llm.apiKey ||
        process.env.OPENCODE_GO_API_KEY ||
        process.env.OPENAI_API_KEY ||
        process.env.OPENAI_ADMIN_KEY,
    },
    temperature: config.llm.temperature,
    maxTokens: optionalMax(config.llm.maxTokens),
    timeout: config.llm.timeoutMs,
  });

  if (!config.llm.useStructuredOutput) {
    return model;
  }

  return model.withStructuredOutput(responseSchema as any, {
    name: config.llm.structuredOutputName,
    method: config.llm.structuredOutputMethod as
      | "jsonSchema"
      | "jsonMode"
      | "functionCalling",
  });
}

export async function invokeStructured<T extends z.ZodTypeAny>(
  responseSchema: T,
  messages: Array<{ role: "system" | "user"; content: string }>
): Promise<z.infer<T>> {
  // Instância única reutilizada tanto para structured output quanto para o
  // fallback de JSON bruto — evita criar dois objetos ChatOpenAI por chamada.
  const baseModel = new ChatOpenAI({
    model: config.llm.model,
    configuration: {
      baseURL: config.llm.baseURL,
      apiKey:
        config.llm.apiKey ||
        process.env.OPENCODE_GO_API_KEY ||
        process.env.OPENAI_API_KEY ||
        process.env.OPENAI_ADMIN_KEY,
    },
    temperature: config.llm.temperature,
    maxTokens: optionalMax(config.llm.maxTokens),
    timeout: config.llm.timeoutMs,
  });

  if (config.llm.useStructuredOutput) {
    try {
      const structured = baseModel.withStructuredOutput(responseSchema as any, {
        name: config.llm.structuredOutputName,
        method: config.llm.structuredOutputMethod as
          | "jsonSchema"
          | "jsonMode"
          | "functionCalling",
      });
      return await structured.invoke(messages) as z.infer<T>;
    } catch {
      // Fall through to raw JSON repair path using the same baseModel.
    }
  }

  // Include the schema description so the model knows what JSON structure to produce
  const schemaDescription = describeSchema(responseSchema);
  const schemaInstruction =
    `You must respond with ONLY valid JSON matching this exact structure:\n${schemaDescription}\n\n` +
    "Do not include any explanation, markdown, or code fences. Return ONLY the raw JSON object.";

  const fallbackMessages = buildRawJsonMessages(messages, schemaInstruction);

  let parsed = await requestRawJson(baseModel, fallbackMessages);
  let validation = responseSchema.safeParse(parsed);
  if (validation.success) return validation.data;

  for (let attempt = 0; attempt < 2; attempt++) {
    const repairMessages = [
      {
        role: "system" as const,
        content:
          "Repair the JSON object so it matches the required schema exactly. Return ONLY JSON.",
      },
      {
        role: "user" as const,
        content: [
          "Validation errors:",
          JSON.stringify(validation.error.issues),
          "Expected schema:",
          schemaDescription,
          "Original JSON:",
          JSON.stringify(parsed),
          "Rules:",
          "- Keep existing data when possible",
          "- Add missing required fields with sensible defaults",
          "- Do not add explanations",
        ].join("\n"),
      },
    ];

    parsed = await requestRawJson(baseModel, repairMessages);
    validation = responseSchema.safeParse(parsed);
    if (validation.success) return validation.data;
  }

  throw validation.error;
}
