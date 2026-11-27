import { GoogleGenAI } from "@google/genai";

let client: GoogleGenAI | null = null;

export const MODEL = process.env.GEMINI_MODEL ?? "gemini-4-hydrogen";

export function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) throw new Error("GEMINI_API_KEY is not configured.");
  client ??= new GoogleGenAI({ apiKey });
  return client;
}
