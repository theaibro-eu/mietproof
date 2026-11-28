import { GoogleGenAI } from "@google/genai";

let client: GoogleGenAI | null = null;

export const MODEL = process.env.GEMINI_MODEL ?? "gemini-4-hydrogen";

export function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) throw new Error("GEMINI_API_KEY is not configured.");
  if (!MODEL) throw new Error("GEMINI_MODEL is not configured.");
  // Preview models are only served on v1beta.
  client ??= new GoogleGenAI({ apiKey, apiVersion: "v1beta" });
  return client;
}

export function logAiError(operation: string, error: unknown): string {
  const record = typeof error === "object" && error !== null ? error as Record<string, unknown> : {};
  const response = typeof record.response === "object" && record.response !== null ? record.response as Record<string, unknown> : {};
  const status = record.status ?? record.code ?? response.status ?? "unknown";
  const message = error instanceof Error ? error.message : typeof record.message === "string" ? record.message : String(error);
  const details = `${operation} failed (model ${MODEL || "unconfigured"}, status ${String(status)}): ${message}`;
  console.error("[MietProof AI]", details, error);
  return details;
}
