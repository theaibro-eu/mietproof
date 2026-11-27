import { z } from "zod";

export const frameQuality = z.enum(["ok", "blurry", "dark", "obstructed"]);

export const walkthroughResultSchema = z.object({
  frames: z.array(z.object({
    index: z.number().int(),
    room: z.string().nullable(),
    quality: frameQuality,
  })),
  rooms: z.array(z.object({
    room: z.string(),
    bestFrame: z.number().int(),
    quality: frameQuality,
    description: z.string(),
    retakeInstruction: z.string().nullable(),
  })),
});

export type WalkthroughResult = z.infer<typeof walkthroughResultSchema>;

export const WALKTHROUGH_SCHEMA = {
  type: "object",
  properties: {
    frames: {
      type: "array",
      items: {
        type: "object",
        properties: {
          index: { type: "integer" },
          room: { type: ["string", "null"] },
          quality: { type: "string", enum: ["ok", "blurry", "dark", "obstructed"] },
        },
        required: ["index", "room", "quality"],
      },
    },
    rooms: {
      type: "array",
      items: {
        type: "object",
        properties: {
          room: { type: "string" },
          bestFrame: { type: "integer" },
          quality: { type: "string", enum: ["ok", "blurry", "dark", "obstructed"] },
          description: { type: "string" },
          retakeInstruction: { type: ["string", "null"] },
        },
        required: ["room", "bestFrame", "quality", "description", "retakeInstruction"],
      },
    },
  },
  required: ["frames", "rooms"],
};

export const walkthroughInstruction = `You assist with Austrian apartment handover documentation. Write in plain, neutral English.
You receive numbered frames from a walkthrough video or photos, and the list of rooms of this property (slug: name, type).
1. Map every frame to exactly one room slug from the list, or null if it shows no listed room.
2. For each room that appears, pick the clearest frame as bestFrame.
3. Judge quality honestly: ok, blurry, dark, or obstructed (surfaces, cracks or the floor not visible).
4. Give a short neutral condition description of what is visible (no legal conclusions, no money).
5. If the best frame for a room is not ok, set retakeInstruction to one specific instruction for a better shot; otherwise null.
Only use room slugs from the list. Do not invent rooms or damage you cannot see.`;
