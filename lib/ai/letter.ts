import { generateJson } from "@/lib/ai/generateJson";
import { logAiError } from "@/lib/ai/client";
import { letterInstruction } from "@/lib/ai/prompts";
import { LETTER_SCHEMA, letterResultSchema, type LetterResult } from "@/lib/ai/schemas";
import type { Role } from "@/types/mietproof";

export async function writeLetterProse(input: { role: Role; apartmentLabel: string }): Promise<LetterResult> {
  try {
    return await generateJson(`Role: ${input.role}\nApartment label: ${input.apartmentLabel}`, letterInstruction, LETTER_SCHEMA, letterResultSchema);
  } catch (error) {
    const debugError = logAiError("Settlement letter prose", error);
    return {
      de: { intro: "Bezugnehmend auf die Wohnungsübergabe übermittle ich die folgende Zusammenstellung.", closing: "Ich ersuche um Prüfung und um eine kurze Rückmeldung." },
      en: { intro: "Following the apartment handover, I am sending the summary below.", closing: "Please review it and send a short reply." },
      ...(process.env.NODE_ENV !== "production" ? { debugError } : {}),
    };
  }
}
