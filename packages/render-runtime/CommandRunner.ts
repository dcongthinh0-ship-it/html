import { execFile } from "node:child_process";

export interface CommandInvocation {
  file: string;
  args: readonly string[];
  cwd?: string;
  timeoutMs?: number;
}

export interface CommandResult {
  exitCode: number;
  stdout: string;
  stderr: string;
}

export interface CommandRunner {
  run(invocation: CommandInvocation): Promise<CommandResult>;
}

/** Executes a binary directly. Arguments are never passed through a shell. */
export class ExecFileCommandRunner implements CommandRunner {
  constructor(private readonly maxBufferBytes = 10 * 1024 * 1024) {}

  run(invocation: CommandInvocation): Promise<CommandResult> {
    return new Promise((resolve) => {
      execFile(
        invocation.file,
        [...invocation.args],
        {
          cwd: invocation.cwd,
          timeout: invocation.timeoutMs,
          maxBuffer: this.maxBufferBytes,
          encoding: "utf8",
          shell: false
        },
        (error, stdout, stderr) => {
          const errorCode = error && typeof error.code === "number" ? error.code : error ? -1 : 0;
          resolve({
            exitCode: errorCode,
            stdout: String(stdout ?? ""),
            stderr: String(stderr || (error ? error.message : ""))
          });
        }
      );
    });
  }
}
