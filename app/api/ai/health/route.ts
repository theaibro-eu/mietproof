import { getAiClient, logAiError, MODEL } from "@/lib/ai/client";

export const maxDuration = 15;

export async function GET(request: Request) {
  void request.headers;
  try {
    const response = await getAiClient().models.generateContent({ model: MODEL, contents: "Reply with OK." });
    if (!response.text?.trim()) throw new Error("The model returned an empty response.");
    return Response.json({ ok: true, model: MODEL });
  } catch (error) {
    const message = logAiError("AI health check", error);
    return Response.json({ ok: false, model: MODEL || null, error: message }, { status: 503 });
  }
}