import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, rm, stat } from "node:fs/promises";
import path from "node:path";
import { assetRefSchema } from "@hot-explainer/domain";
import {
  renderProgressEventSchema,
  renderRequestSchema,
  renderStatusRecordSchema,
  type RenderExecutor,
  type RenderProgressListener,
  type RenderRequest,
  type RenderResult,
  type RenderStage,
  type RenderStatus,
  type RenderStatusStore
} from "./contracts";
import {
  ExecFileCommandRunner,
  type CommandInvocation,
  type CommandRunner
} from "./CommandRunner";
import { noopRenderStatusStore } from "./RenderStatusStore";

export type RenderExecutionErrorCode =
  | "MISSING_INPUT"
  | "INVALID_PROPS"
  | "COMMAND_FAILED"
  | "EMPTY_OUTPUT"
  | "INVALID_PROBE_OUTPUT"
  | "DURATION_MISMATCH"
  | "RENDER_FAILED";

export class RenderExecutionError extends Error {
  constructor(
    readonly code: RenderExecutionErrorCode,
    message: string,
    readonly details?: Record<string, unknown>
  ) {
    super(message);
    this.name = "RenderExecutionError";
  }
}

export interface RemotionFfmpegRenderExecutorOptions {
  commandRunner?: CommandRunner;
  statusStore?: RenderStatusStore;
  onProgress?: RenderProgressListener;
  remotionCommand?: string;
  ffmpegCommand?: string;
  ffprobeCommand?: string;
  browserExecutable?: string;
  concurrency?: number;
  durationToleranceSeconds?: number;
  commandTimeoutMs?: number;
}

export class RemotionFfmpegRenderExecutor implements RenderExecutor {
  private readonly commandRunner: CommandRunner;
  private readonly statusStore: RenderStatusStore;
  private readonly onProgress?: RenderProgressListener;
  private readonly remotionCommand: string;
  private readonly ffmpegCommand: string;
  private readonly ffprobeCommand: string;
  private readonly browserExecutable?: string;
  private readonly concurrency?: number;
  private readonly durationToleranceSeconds: number;
  private readonly commandTimeoutMs: number;

  constructor(options: RemotionFfmpegRenderExecutorOptions = {}) {
    this.commandRunner = options.commandRunner ?? new ExecFileCommandRunner();
    this.statusStore = options.statusStore ?? noopRenderStatusStore;
    this.onProgress = options.onProgress;
    this.remotionCommand = options.remotionCommand ?? "remotion";
    this.ffmpegCommand = options.ffmpegCommand ?? "ffmpeg";
    this.ffprobeCommand = options.ffprobeCommand ?? "ffprobe";
    this.browserExecutable = options.browserExecutable;
    this.concurrency = options.concurrency;
    this.durationToleranceSeconds = options.durationToleranceSeconds ?? 0.5;
    this.commandTimeoutMs = options.commandTimeoutMs ?? 30 * 60 * 1000;
    if (this.durationToleranceSeconds < 0) throw new Error("durationToleranceSeconds cannot be negative");
  }

  async execute(input: RenderRequest): Promise<RenderResult> {
    const request = renderRequestSchema.parse(input);
    const intermediatePath = `${request.outputPath}.${request.renderId}.video-only.mp4`;

    try {
      await this.update(request, "validating", 0.05);
      await validateInputFile(request.propsPath, "props");
      await validateProps(request.propsPath);
      await validateInputFile(request.audioPath, "audio");
      await mkdir(path.dirname(request.outputPath), { recursive: true });
      await Promise.all([
        rm(request.outputPath, { force: true }),
        rm(intermediatePath, { force: true })
      ]);

      await this.update(request, "rendering", 0.15);
      const remotionArgs = [
        "render",
        request.entryPoint,
        request.compositionId,
        intermediatePath,
        "--props",
        request.propsPath,
        "--codec",
        "h264",
        "--muted"
      ];
      if (this.concurrency) remotionArgs.push("--concurrency", String(this.concurrency));
      if (this.browserExecutable) remotionArgs.push("--browser-executable", this.browserExecutable);
      await this.runCommand({
        file: this.remotionCommand,
        args: remotionArgs,
        timeoutMs: this.commandTimeoutMs
      });
      await assertNonEmptyOutput(intermediatePath, "Remotion");

      await this.update(request, "muxing", 0.55);
      await this.runCommand({
        file: this.ffmpegCommand,
        args: [
          "-y",
          "-i",
          intermediatePath,
          "-i",
          request.audioPath,
          "-map",
          "0:v:0",
          "-map",
          "1:a:0",
          "-c:v",
          "copy",
          "-c:a",
          "aac",
          "-movflags",
          "+faststart",
          "-shortest",
          request.outputPath
        ],
        timeoutMs: this.commandTimeoutMs
      });
      const outputStats = await assertNonEmptyOutput(request.outputPath, "FFmpeg");

      await this.update(request, "verifying", 0.85);
      const probe = await this.runCommand({
        file: this.ffprobeCommand,
        args: [
          "-v",
          "error",
          "-show_entries",
          "format=duration",
          "-of",
          "json",
          request.outputPath
        ],
        timeoutMs: Math.min(this.commandTimeoutMs, 60_000)
      });
      const durationSeconds = parseProbeDuration(probe.stdout);
      const durationDeltaSeconds = Math.abs(durationSeconds - request.expectedDurationSeconds);
      if (durationDeltaSeconds > this.durationToleranceSeconds) {
        throw new RenderExecutionError(
          "DURATION_MISMATCH",
          `Rendered duration differs by ${durationDeltaSeconds.toFixed(3)}s; tolerance is ${this.durationToleranceSeconds.toFixed(3)}s`,
          {
            expectedDurationSeconds: request.expectedDurationSeconds,
            durationSeconds,
            durationDeltaSeconds,
            durationToleranceSeconds: this.durationToleranceSeconds
          }
        );
      }

      const outputBytes = await readFile(request.outputPath);
      const outputAsset = assetRefSchema.parse({
        assetId: request.outputAssetId ?? `asset-render-${randomUUID()}`,
        projectId: request.projectId,
        kind: "video",
        location: { type: "local", path: request.outputPath },
        source: {
          type: "generated",
          producerType: "tool",
          producerId: "render-runtime",
          producerVersion: "0.1.0"
        },
        createdAt: new Date().toISOString(),
        fileName: path.basename(request.outputPath),
        mimeType: "video/mp4",
        sizeBytes: outputStats.size,
        sha256: createHash("sha256").update(outputBytes).digest("hex"),
        metadata: {
          durationSeconds,
          expectedDurationSeconds: request.expectedDurationSeconds,
          durationDeltaSeconds
        }
      });

      await this.update(request, "completed", 1, undefined, durationSeconds);
      return {
        renderId: request.renderId,
        projectId: request.projectId,
        outputAsset,
        expectedDurationSeconds: request.expectedDurationSeconds,
        durationSeconds,
        durationDeltaSeconds
      };
    } catch (cause) {
      const error = normalizeRenderError(cause);
      await this.update(request, "failed", 1, error);
      throw error;
    } finally {
      await rm(intermediatePath, { force: true });
    }
  }

  private async runCommand(invocation: CommandInvocation) {
    const result = await this.commandRunner.run(invocation);
    if (result.exitCode !== 0) {
      const diagnostic = commandDiagnostic(result.stderr);
      throw new RenderExecutionError(
        "COMMAND_FAILED",
        `${invocation.file} exited with code ${result.exitCode}: ${diagnostic}`,
        { command: invocation.file, exitCode: result.exitCode }
      );
    }
    return result;
  }

  private async update(
    request: RenderRequest,
    stage: RenderStage,
    progress: number,
    error?: RenderExecutionError,
    durationSeconds?: number
  ) {
    const timestamp = new Date().toISOString();
    const status = statusForStage(stage);
    const record = renderStatusRecordSchema.parse({
      renderId: request.renderId,
      projectId: request.projectId,
      status,
      progress,
      outputPath: request.outputPath,
      updatedAt: timestamp,
      error: error ? { code: error.code, message: error.message } : undefined,
      durationSeconds
    });
    await this.statusStore.save(record);
    if (this.onProgress) {
      const event = renderProgressEventSchema.parse({
        renderId: request.renderId,
        projectId: request.projectId,
        stage,
        progress,
        timestamp,
        message: error?.message
      });
      await this.onProgress(event);
    }
  }
}

function commandDiagnostic(stderr: string) {
  const normalized = stderr.trim() || "no diagnostic output";
  const maxLength = 1_750;
  return normalized.length <= maxLength ? normalized : `…${normalized.slice(-maxLength)}`;
}

function statusForStage(stage: RenderStage): RenderStatus {
  if (stage === "completed") return "succeeded";
  if (stage === "failed") return "failed";
  return stage;
}

async function validateInputFile(filePath: string, label: string) {
  try {
    const stats = await stat(filePath);
    if (!stats.isFile()) throw new Error("not a file");
  } catch {
    throw new RenderExecutionError("MISSING_INPUT", `${label} input does not exist: ${filePath}`, {
      input: label,
      path: filePath
    });
  }
}

async function validateProps(propsPath: string) {
  try {
    JSON.parse(await readFile(propsPath, "utf8"));
  } catch {
    throw new RenderExecutionError("INVALID_PROPS", `Render props are not valid JSON: ${propsPath}`, {
      path: propsPath
    });
  }
}

async function assertNonEmptyOutput(outputPath: string, producer: string) {
  try {
    const stats = await stat(outputPath);
    if (!stats.isFile() || stats.size === 0) throw new Error("empty output");
    return stats;
  } catch {
    throw new RenderExecutionError("EMPTY_OUTPUT", `${producer} did not create a non-empty output: ${outputPath}`, {
      path: outputPath,
      producer
    });
  }
}

function parseProbeDuration(stdout: string) {
  try {
    const value = JSON.parse(stdout) as { format?: { duration?: string | number } };
    const duration = Number(value.format?.duration);
    if (!Number.isFinite(duration) || duration <= 0) throw new Error("invalid duration");
    return duration;
  } catch {
    throw new RenderExecutionError("INVALID_PROBE_OUTPUT", "ffprobe did not return a valid positive duration");
  }
}

function normalizeRenderError(cause: unknown) {
  if (cause instanceof RenderExecutionError) return cause;
  return new RenderExecutionError(
    "RENDER_FAILED",
    cause instanceof Error ? cause.message : String(cause)
  );
}
