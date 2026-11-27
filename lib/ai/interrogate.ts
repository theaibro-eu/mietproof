import { generateJson } from "@/lib/ai/generateJson";
import { urlToInlinePart } from "@/lib/ai/image";
import { handoverSystemInstruction, interrogationInstruction } from "@/lib/ai/prompts";
import { INTERROGATION_SCHEMA, interrogationResultSchema, type InterrogationResult } from "@/lib/ai/schemas";

export async function interrogatePhoto(input: { imageUrl: string; room: string; itemLabel: string }): Promise<InterrogationResult> {
  try {
    const image = await urlToInlinePart(input.imageUrl);
    return await generateJson(
      `${interrogationInstruction}\nRoom: ${input.room}\nItem: ${input.itemLabel}`,
      handoverSystemInstruction,
      INTERROGATION_SCHEMA,
      interrogationResultSchema,
      [image],
    );
  } catch {
    return { ok: true, issue: null, retakeInstruction: "" };
  }
}
