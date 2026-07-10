import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { z } from "zod";
import { createDefaultVoiceRegistry } from "@hot-explainer/voice-runtime";

const requestSchema = z.object({
  provider: z.enum(["macos-say", "edge-tts"]).default("macos-say"),
  voice: z.string().min(1)
});

const previewCopy: Record<string, string> = {
  Tingting: "你好，这是一段成片声音试听。",
  Sinji: "你好，呢段係成片聲音試聽。",
  Meijia: "你好，這是一段成片聲音試聽。",
  Yuna: "안녕하세요. 이것은 영상 목소리 미리듣기입니다."
};

export async function GET(request: Request) {
  const url = new URL(request.url);
  const voice = url.searchParams.get("voice");
  if (voice) {
    const provider = url.searchParams.get("provider") ?? "macos-say";
    const parsed = requestSchema.parse({ provider, voice });
    return synthesizePreview(parsed.provider, parsed.voice);
  }
  const capabilities = await createDefaultVoiceRegistry().capabilities();
  return Response.json({ capabilities });
}

export async function POST(request: Request) {
  const { provider, voice } = requestSchema.parse(await request.json());
  return synthesizePreview(provider, voice);
}

async function synthesizePreview(provider: "macos-say" | "edge-tts", voice: string) {
  const directory = await mkdtemp(path.join(tmpdir(), "studio-voice-"));
  const outputPath = path.join(directory, provider === "edge-tts" ? "preview.mp3" : "preview.wav");

  try {
    const result = await createDefaultVoiceRegistry().synthesize(provider, {
      text: previewCopy[voice] ?? "你好，这是一段成片声音试听。",
      voiceId: voice,
      outputPath
    });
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
