import type { Part } from "@google/genai";
import type { ZodType } from "zod";
import { getAiClient, MODEL } from "@/lib/ai/client";

export async function generateJson<T>(
  prompt: string,
  systemInstruction: string,
  responseJsonSchema: unknown,
  validator: ZodType<T>,
  imageParts: Part[] = [],
): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const res = await getAiClient().models.generateContent({
        model: MODEL,
        contents: [{ role: "user", parts: [{ text: prompt }, ...imageParts] }],
        config: { systemInstruction, responseMimeType: "application/json", responseJsonSchema, temperature: 0.2 },
      });
      return validator.parse(JSON.parse(res.text ?? ""));
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError;
}
