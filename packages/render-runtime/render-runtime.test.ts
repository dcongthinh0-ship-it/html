import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, it } from "node:test";
import {
  InMemoryRenderStatusStore,
  RemotionFfmpegRenderExecutor,
  RenderExecutionError,
  buildFinalQAReport,
  type CommandInvocation,
  type CommandResult,
  type CommandRunner,
  type RenderProgressEvent
} from "./index";

const temporaryDirectories: string[] = [];

afterEach(async () => {
  await Promise.all(temporaryDirectories.splice(0).map((directory) => rm(directory, { recursive: true, force: true })));
});

async function fixture() {
  const directory = await mkdtemp(path.join(tmpdir(), "render-runtime-"));
  temporaryDirectories.push(directory);
  const propsPath = path.join(directory, "props.json");
  const audioPath = path.join(directory, "voice.wav");
  const outputPath = path.join(directory, "final.mp4");
  await writeFile(propsPath, JSON.stringify({ video: { title: "测试" }, scenes: [] }));
  await writeFile(audioPath, "fake-audio");
  return { directory, propsPath, audioPath, outputPath };
}

class FakeCommandRunner implements CommandRunner {
  readonly calls: CommandInvocation[] = [];

  constructor(private readonly handle: (invocation: CommandInvocation) => Promise<CommandResult>) {}

  async run(invocation: CommandInvocation) {
    this.calls.push({ ...invocation, args: [...invocation.args] });
    return this.handle(invocation);
  }
}

function request(files: Awaited<ReturnType<typeof fixture>>) {
  return {
    renderId: "render-1",
    projectId: "project-1",
    compositionId: "TechExplainerLandscapeTemplate",
    entryPoint: "packages/remotion/Root.tsx",
    propsPath: files.propsPath,
    audioPath: files.audioPath,
    outputPath: files.outputPath,
    expectedDurationSeconds: 12
  };
}

describe("RemotionFfmpegRenderExecutor", () => {
  it("renders, muxes and verifies a non-empty output through argument-array commands", async () => {
    const files = await fixture();
    const runner = new FakeCommandRunner(async (invocation) => {
      if (invocation.file === "remotion") {
        await writeFile(invocation.args[3], "silent-video");
      }
      if (invocation.file === "ffmpeg") await writeFile(invocation.args.at(-1)!, "final-video");
      return invocation.file === "ffprobe"
        ? { exitCode: 0, stdout: JSON.stringify({ format: { duration: "12.2" } }), stderr: "" }
        : { exitCode: 0, stdout: "", stderr: "" };
    });
    const statuses = new InMemoryRenderStatusStore();
    const events: RenderProgressEvent[] = [];
    const executor = new RemotionFfmpegRenderExecutor({
      commandRunner: runner,
      statusStore: statuses,
      browserExecutable: "/Applications/Test Browser",
      onProgress: async (event) => {
        events.push(event);
      },
      durationToleranceSeconds: 0.5
    });

    const result = await executor.execute(request(files));

    assert.equal(result.durationSeconds, 12.2);
    assert.equal(result.outputAsset.kind, "video");
    assert.equal(result.outputAsset.mimeType, "video/mp4");
    assert.equal(result.outputAsset.sizeBytes, Buffer.byteLength("final-video"));
    assert.equal(await readFile(result.outputAsset.location.type === "local" ? result.outputAsset.location.path : "", "utf8"), "final-video");
    assert.deepEqual(runner.calls.map((call) => call.file), ["remotion", "ffmpeg", "ffprobe"]);
    assert.ok(runner.calls.every((call) => Array.isArray(call.args)));
    assert.deepEqual(runner.calls[0].args.slice(-2), ["--browser-executable", "/Applications/Test Browser"]);
    assert.equal(statuses.get("render-1")?.status, "succeeded");
    assert.deepEqual(events.map((event) => event.stage), ["validating", "rendering", "muxing", "verifying", "completed"]);
  });

  it("fails before commands run when audio input is missing", async () => {
    const files = await fixture();
    await rm(files.audioPath);
    const runner = new FakeCommandRunner(async () => ({ exitCode: 0, stdout: "", stderr: "" }));
    const statuses = new InMemoryRenderStatusStore();
    const executor = new RemotionFfmpegRenderExecutor({ commandRunner: runner, statusStore: statuses });

    await assert.rejects(
      executor.execute(request(files)),
      (error) => error instanceof RenderExecutionError && error.code === "MISSING_INPUT"
    );
    assert.equal(runner.calls.length, 0);
    assert.equal(statuses.get("render-1")?.status, "failed");
  });

  it("rejects a missing or zero-byte muxed output", async () => {
    const files = await fixture();
    const runner = new FakeCommandRunner(async (invocation) => {
      if (invocation.file === "remotion") {
        await writeFile(invocation.args[3], "silent-video");
      }
      if (invocation.file === "ffmpeg") await writeFile(invocation.args.at(-1)!, "");
      return { exitCode: 0, stdout: "", stderr: "" };
    });
    const executor = new RemotionFfmpegRenderExecutor({ commandRunner: runner });

    await assert.rejects(
      executor.execute(request(files)),
      (error) => error instanceof RenderExecutionError && error.code === "EMPTY_OUTPUT"
    );
    assert.deepEqual(runner.calls.map((call) => call.file), ["remotion", "ffmpeg"]);
  });

  it("surfaces a non-zero command exit without starting later stages", async () => {
    const files = await fixture();
    const runner = new FakeCommandRunner(async () => ({ exitCode: 17, stdout: "", stderr: "render crashed" }));
    const executor = new RemotionFfmpegRenderExecutor({ commandRunner: runner });

    await assert.rejects(
      executor.execute(request(files)),
      (error) => error instanceof RenderExecutionError && error.code === "COMMAND_FAILED" && error.message.includes("render crashed")
    );
    assert.deepEqual(runner.calls.map((call) => call.file), ["remotion"]);
  });

  it("rejects output whose ffprobe duration exceeds tolerance", async () => {
    const files = await fixture();
    const runner = new FakeCommandRunner(async (invocation) => {
      if (invocation.file === "remotion") {
        await writeFile(invocation.args[3], "silent-video");
      }
      if (invocation.file === "ffmpeg") await writeFile(invocation.args.at(-1)!, "final-video");
      return invocation.file === "ffprobe"
        ? { exitCode: 0, stdout: JSON.stringify({ format: { duration: "15" } }), stderr: "" }
        : { exitCode: 0, stdout: "", stderr: "" };
    });
    const executor = new RemotionFfmpegRenderExecutor({ commandRunner: runner, durationToleranceSeconds: 0.25 });

    await assert.rejects(
      executor.execute(request(files)),
      (error) => error instanceof RenderExecutionError && error.code === "DURATION_MISMATCH"
    );
  });
});

describe("FinalQA", () => {
  it("groups findings into targeted agent rework decisions", () => {
    const report = buildFinalQAReport({
      projectId: "project-1",
      renderId: "render-1",
      findings: [
        { id: "finding-1", category: "audio", severity: "major", message: "旁白削波", target: { type: "asset", id: "audio-1" }, suggestedAction: "降低增益" },
        { id: "finding-2", category: "subtitle", severity: "minor", message: "字幕压线", target: { type: "subtitle", id: "subtitle-8" }, suggestedAction: "上移字幕" },
        { id: "finding-3", category: "facts", severity: "blocker", message: "数字缺证据", target: { type: "claim", id: "claim-2" }, suggestedAction: "重新核验来源" }
      ]
    });

    assert.equal(report.status, "rework_required");
    assert.deepEqual(report.reworkDecisions.map((decision) => decision.ownerAgentId), ["voice-director", "subtitle-aligner", "fact-checker"]);
    assert.deepEqual(report.reworkDecisions[2].targetIds, ["claim-2"]);
  });
});
