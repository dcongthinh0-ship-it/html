import { execFile } from "node:child_process";
import { mkdtemp, rename, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import type { VoiceDescriptor, VoiceProvider, VoiceSynthesisRequest } from "./VoiceProvider";
import { VoiceRegistry } from "./VoiceRegistry";

const execFileAsync = promisify(execFile);

async function commandAvailable(command: string) {
  try {
    await execFileAsync("which", [command], { timeout: 3_000 });
    return true;
  } catch {
    return false;
  }
}

const macVoiceMetadata: Record<string, Omit<VoiceDescriptor, "id" | "providerId">> = {
  Tingting: { label: "婷婷", locale: "zh-CN", gender: "female", description: "清晰普通话女声" },
  Sinji: { label: "善怡", locale: "zh-HK", gender: "female", description: "自然粤语女声" },
  Meijia: { label: "美佳", locale: "zh-TW", gender: "female", description: "温和台湾女声" },
  Yuna: { label: "Yuna", locale: "ko-KR", gender: "female", description: "明亮韩语女声" }
};

export class MacOSVoiceProvider implements VoiceProvider {
  readonly id = "macos-say";
  readonly developmentFallbackOnly = true;

  async isAvailable() {
    return process.platform === "darwin" && commandAvailable("say");
  }

  async listVoices(): Promise<VoiceDescriptor[]> {
    if (!(await this.isAvailable())) return [];
    const { stdout } = await execFileAsync("say", ["-v", "?"], { timeout: 10_000 });
    return Object.entries(macVoiceMetadata)
      .filter(([voiceId]) => stdout.split("\n").some((line) => line.startsWith(`${voiceId} `) || line.startsWith(`${voiceId}\t`)))
      .map(([id, descriptor]) => ({ id, providerId: this.id, ...descriptor }));
  }

  async synthesize(request: VoiceSynthesisRequest) {
    const extension = path.extname(request.outputPath).toLowerCase();
    const rate = String(Math.round(180 * (request.speed ?? 1)));
    if (extension === ".wav") {
      const directory = await mkdtemp(path.join(tmpdir(), "voice-provider-"));
      const intermediate = path.join(directory, "voice.aiff");
      try {
        await execFileAsync("say", ["-v", request.voiceId, "-r", rate, "-o", intermediate, request.text], { timeout: 120_000 });
        await execFileAsync("afconvert", ["-f", "WAVE", "-d", "LEI16", intermediate, request.outputPath], { timeout: 30_000 });
      } finally {
        await rm(directory, { recursive: true, force: true });
      }
      return { providerId: this.id, voiceId: request.voiceId, outputPath: request.outputPath, format: "wav" as const };
    }
    await execFileAsync("say", ["-v", request.voiceId, "-r", rate, "-o", request.outputPath, request.text], { timeout: 120_000 });
    return { providerId: this.id, voiceId: request.voiceId, outputPath: request.outputPath, format: "aiff" as const };
  }
}

const edgeVoices: VoiceDescriptor[] = [
  { id: "zh-CN-XiaoxiaoNeural", providerId: "edge-tts", label: "晓晓", locale: "zh-CN", gender: "female", description: "自然普通话女声" },
  { id: "zh-CN-YunxiNeural", providerId: "edge-tts", label: "云希", locale: "zh-CN", gender: "male", description: "沉稳普通话男声" },
  { id: "zh-HK-HiuMaanNeural", providerId: "edge-tts", label: "晓曼", locale: "zh-HK", gender: "female", description: "自然粤语女声" },
  { id: "zh-TW-HsiaoChenNeural", providerId: "edge-tts", label: "曉臻", locale: "zh-TW", gender: "female", description: "自然台湾女声" },
  { id: "ko-KR-SunHiNeural", providerId: "edge-tts", label: "SunHi", locale: "ko-KR", gender: "female", description: "自然韩语女声" }
];

export class EdgeTtsVoiceProvider implements VoiceProvider {
  readonly id = "edge-tts";

  isAvailable() {
    return commandAvailable("edge-tts");
  }

  async listVoices() {
    return (await this.isAvailable()) ? [...edgeVoices] : [];
  }

  async synthesize(request: VoiceSynthesisRequest) {
    try {
      await retryTransientEdgeTtsFailure(async (attempt) => {
        const temporaryOutputPath = `${request.outputPath}.partial-${process.pid}-${Date.now()}-${attempt}`;
        try {
          await execFileAsync("edge-tts", createEdgeTtsArguments({ ...request, outputPath: temporaryOutputPath }), { timeout: 120_000 });
          await rename(temporaryOutputPath, request.outputPath);
        } finally {
          await rm(temporaryOutputPath, { force: true });
        }
      });
    } catch {
      // execFile includes the entire command in its error message, which can
      // include a configured proxy. Never let that reach project status/logs.
      throw new Error("Edge Neural 配音生成失败，请检查网络、代理和所选音色。");
    }
    return { providerId: this.id, voiceId: request.voiceId, outputPath: request.outputPath, format: "mp3" as const };
  }
}

export async function retryTransientEdgeTtsFailure(
  operation: (attempt: number) => Promise<void>,
  options: { attempts?: number; delay?: (milliseconds: number) => Promise<void> } = {}
) {
  const attempts = Math.max(1, Math.min(4, Math.floor(options.attempts ?? 3)));
  const delay = options.delay ?? ((milliseconds) => new Promise<void>((resolve) => setTimeout(resolve, milliseconds)));
  let lastError: unknown;
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      await operation(attempt);
      return;
    } catch (error) {
      lastError = error;
      if (attempt < attempts) await delay(400 * attempt);
    }
  }
  throw lastError instanceof Error ? lastError : new Error("Edge TTS synthesis failed");
}

/**
 * edge-tts needs an explicit proxy flag in this desktop runtime. Keep the
 * configured value out of artifacts and logs; it is only passed to the child
 * process when the environment already provides one.
 */
export function createEdgeTtsArguments(request: VoiceSynthesisRequest, proxy = configuredEdgeTtsProxy()) {
  const speed = Math.round(((request.speed ?? 1) - 1) * 100);
  const args = [
    "--voice", request.voiceId,
    "--rate", `${speed >= 0 ? "+" : ""}${speed}%`,
    "--pitch", request.pitch ?? "+0Hz",
    "--volume", request.volume ?? "+0%",
    "--text", request.text,
    "--write-media", request.outputPath
  ];
  if (proxy) args.push("--proxy", proxy);
  return args;
}

function configuredEdgeTtsProxy() {
  return process.env.EDGE_TTS_PROXY || process.env.HTTPS_PROXY || process.env.HTTP_PROXY;
}

export function createDefaultVoiceRegistry() {
  return new VoiceRegistry([new MacOSVoiceProvider(), new EdgeTtsVoiceProvider()]);
}
