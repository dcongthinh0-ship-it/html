import { randomUUID } from "node:crypto";
import { spawn } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

export interface MediaWorkerRequest {
  id: string;
  operation: "health" | "normalize_transcript" | "probe_audio" | "asr_transcribe";
  payload: Record<string, unknown>;
}

export type MediaWorkerResponse<T> =
  | { id: string; ok: true; result: T }
  | { id: string; ok: false; error: { code: string; message: string } };

export interface MediaPythonClientOptions {
  pythonCommand?: string;
  workerPath?: string;
  timeoutMs?: number;
}

export class MediaWorkerUnavailableError extends Error {
  constructor(message: string, readonly causeCode = "MEDIA_WORKER_UNAVAILABLE") {
    super(message);
    this.name = "MediaWorkerUnavailableError";
  }
}

export class MediaPythonClient {
  private readonly pythonCommand: string;
  private readonly workerPath: string;
  private readonly timeoutMs: number;

  constructor(options: MediaPythonClientOptions = {}) {
    this.pythonCommand = options.pythonCommand ?? process.env.PYTHON_COMMAND ?? "python3";
    this.workerPath = options.workerPath ?? path.join(findWorkspaceRoot(process.cwd()), "workers/media-python/worker.py");
    this.timeoutMs = options.timeoutMs ?? 30_000;
  }

  call<T>(operation: MediaWorkerRequest["operation"], payload: Record<string, unknown> = {}): Promise<T> {
    const request: MediaWorkerRequest = { id: randomUUID(), operation, payload };
    return new Promise<T>((resolve, reject) => {
      const child = spawn(this.pythonCommand, [this.workerPath], { stdio: ["pipe", "pipe", "pipe"] });
      let stdout = "";
      let stderr = "";
      const timer = setTimeout(() => {
        child.kill("SIGKILL");
        reject(new MediaWorkerUnavailableError(`Media worker timed out after ${this.timeoutMs}ms`, "TIMEOUT"));
      }, this.timeoutMs);
      child.stdout.setEncoding("utf8").on("data", (chunk: string) => { stdout += chunk; });
      child.stderr.setEncoding("utf8").on("data", (chunk: string) => { stderr += chunk; });
      child.once("error", (error) => {
        clearTimeout(timer);
        reject(new MediaWorkerUnavailableError(error.message, "SPAWN_ERROR"));
      });
      child.once("close", () => {
        clearTimeout(timer);
        try {
          const response = JSON.parse(stdout) as MediaWorkerResponse<T>;
          if (response.ok) resolve(response.result);
          else reject(new MediaWorkerUnavailableError(response.error.message, response.error.code));
        } catch {
          reject(new MediaWorkerUnavailableError(stderr || "Media worker returned invalid JSON", "INVALID_RESPONSE"));
        }
      });
      child.stdin.end(JSON.stringify(request));
    });
  }

  async health() {
    try {
      return await this.call<Record<string, unknown>>("health");
    } catch (error) {
      return { status: "unavailable", reason: error instanceof Error ? error.message : String(error), capabilities: {} };
    }
  }
}

function findWorkspaceRoot(startDirectory: string) {
  let current = path.resolve(startDirectory);
  while (true) {
    const packageFile = path.join(current, "package.json");
    if (existsSync(packageFile)) {
      try {
        const parsed = JSON.parse(readFileSync(packageFile, "utf8")) as { workspaces?: unknown };
        if (parsed.workspaces) return current;
      } catch {
        // Continue walking to allow execution from a nested package.
      }
    }
    const parent = path.dirname(current);
    if (parent === current) return startDirectory;
    current = parent;
  }
}
