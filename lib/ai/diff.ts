import { generateJson } from "@/lib/ai/generateJson";
import { urlToInlinePart } from "@/lib/ai/image";
import { diffInstruction } from "@/lib/ai/prompts";
import { DIFF_SCHEMA, diffResultSchema, type DiffResult } from "@/lib/ai/schemas";

export async function diffPhotos(input: { moveInUrl: string; moveOutUrl: string; itemLabel: string; note: string }): Promise<DiffResult> {
  try {
    const [moveIn, moveOut] = await Promise.all([urlToInlinePart(input.moveInUrl), urlToInlinePart(input.moveOutUrl)]);
    return await generateJson(
      `Item: ${input.itemLabel}\nUser note: ${input.note || "None"}\nThe first image is Move-In. The second image is Move-Out.`,
      diffInstruction,
      DIFF_SCHEMA,
      diffResultSchema,
      [moveIn, moveOut],
    );
  } catch {
    return { classification: "NORMAL_WEAR", confidence: "low", neutralDescription: input.note, reasoning: "AI unavailable – please decide" };
  }
}
