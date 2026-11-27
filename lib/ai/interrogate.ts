import { belongsToApartment, loadItemContext } from "@/lib/ai/context";
import { generateJson } from "@/lib/ai/generateJson";
import { urlToInlinePart } from "@/lib/ai/image";
import { handoverSystemInstruction, interrogationInstruction } from "@/lib/ai/prompts";
import { INTERROGATION_SCHEMA, interrogationResultSchema, type InterrogationResult } from "@/lib/ai/schemas";

export async function interrogatePhoto(input: { apartmentId: string; room: string; itemKey: string; imageUrl: string }): Promise<InterrogationResult> {
  try {
    if (!belongsToApartment(input.imageUrl, input.apartmentId)) throw new Error("Foreign image.");
    const context = await loadItemContext(input.apartmentId, input.room, input.itemKey);
    const image = await urlToInlinePart(input.imageUrl);
    return await generateJson(`${interrogationInstruction}\n${context.text}`, handoverSystemInstruction, INTERROGATION_SCHEMA, interrogationResultSchema, [image]);
  } catch {
    return { ok: true, issue: null, retakeInstruction: "" };
  }
}
