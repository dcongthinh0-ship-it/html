import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { z } from "zod";
import { createDefaultVoiceRegistry } from "@hot-explainer/voice-runtime";

const requestSchema = z.object({
  provider: z.enum(["macos-say", "edge-tts"]).default("edge-tts"),
  voice: z.string().min(1),
  speed: z.coerce.number().positive().max(2).default(1),
  style: z.enum(["neutral", "professional", "warm", "energetic", "calm"]).default("professional"),
  pitch: z.string().default("0Hz"),
  volume: z.string().default("+0%"),
  text: z.string().trim().min(1).max(360).optional(),
  developmentFallback: z.boolean().default(false)
});

const defaultPreviewCopy = "这不是固定提示音，而是成片真实口播的试听。我们会先用证据判断，再把复杂问题讲得清楚、自然、有节奏。";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const voice = url.searchParams.get("voice");
  if (voice) {
    const parsed = requestSchema.parse({
      provider: url.searchParams.get("provider") ?? "edge-tts",
      voice,
      speed: url.searchParams.get("speed") ?? "1",
      style: url.searchParams.get("style") ?? "professional",
      pitch: url.searchParams.get("pitch") ?? "0Hz",
      volume: url.searchParams.get("volume") ?? "+0%",
      text: url.searchParams.get("text") ?? undefined,
      developmentFallback: url.searchParams.get("developmentFallback") === "true"
    });
    return synthesizePreview(parsed);
  }
  const capabilities = await createDefaultVoiceRegistry().capabilities();
  return Response.json({ capabilities });
}

export async function POST(request: Request) {
  return synthesizePreview(requestSchema.parse(await request.json()));
}

async function synthesizePreview(input: z.infer<typeof requestSchema>) {
  const directory = await mkdtemp(path.join(tmpdir(), "studio-voice-"));
  const outputPath = path.join(directory, input.provider === "edge-tts" ? "preview.mp3" : "preview.wav");

  try {
    const result = await createDefaultVoiceRegistry().synthesize(
      input.provider,
      {
        text: input.text ?? defaultPreviewCopy,
        voiceId: input.voice,
        outputPath,
        speed: input.speed,
        style: input.style,
        pitch: input.pitch,
        volume: input.volume
      },
      { allowDevelopmentFallback: input.developmentFallback }
    );
    const audio = await readFile(result.outputPath);
    return new Response(audio, {
      headers: {
        "Content-Type": result.format === "mp3" ? "audio/mpeg" : "audio/wav",
        "Cache-Control": "no-store"
      }
    });
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : "声音试听暂不可用。" }, { status: 503 });
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}
