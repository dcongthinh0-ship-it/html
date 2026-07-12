import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, it } from "node:test";
import {
  RemotionFfmpegRenderExecutor,
  type CommandInvocation,
  type CommandResult,
  type CommandRunner,
  type RenderStatusRecord
} from "@hot-explainer/render-runtime";
import type { ProjectRequest } from "@hot-explainer/shared";
import { FileProjectStore, LogWriter, ProjectPaths } from "@hot-explainer/storage";
import { LocalJobRunner } from "./LocalJobRunner";
import { WorkflowRunner } from "./WorkflowRunner";

const temporaryDirectories: string[] = [];

afterEach(async () => {
  await Promise.all(temporaryDirectories.splice(0).map((directory) => rm(directory, { recursive: true, force: true })));
});

class FakeCommandRunner implements CommandRunner {
  readonly calls: CommandInvocation[] = [];

  constructor(private readonly handler: (invocation: CommandInvocation) => Promise<CommandResult>) {}

  async run(invocation: CommandInvocation) {
    this.calls.push({ ...invocation, args: [...invocation.args] });
    return this.handler(invocation);
  }
}

const request: ProjectRequest = {
  topic: "渲染集成测试",
  target_platform: "B站",
  duration: "3分钟",
  language: "中文",
  style: "技术解释",
  persona: "懂技术的朋友",
  time_range: "最近30天",
  source_platforms: ["YouTube"],
  output_format: "landscape_16_9",
  full_animation: true
};

async function createFixture(audioFormat: "aiff" | "mp3") {
  const storageDirectory = await mkdtemp(path.join(tmpdir(), "workflow-render-"));
  temporaryDirectories.push(storageDirectory);
  const paths = new ProjectPaths(storageDirectory);
  const store = new FileProjectStore(paths);
  const project = await store.createProject(request);
  const projectId = project.manifest.project_id;
  const beats = [
    ["beat-001", 0, 4],
    ["beat-002", 4, 8],
    ["beat-003", 8, 12.2]
  ].map(([id, start, end], order) => ({
    id: String(id),
    order,
    narration: `第 ${order + 1} 个经过来源核验的中文判断，解释创作者该如何做出具体选择。`.repeat(2),
    sourceIds: ["source-1"],
    evidence: [{ sourceId: "source-1", claim: "公开来源支持本条可复述判断。" }],
    onScreenText: [`判断 ${order + 1}`],
    visualIntent: { layout: "comparison", description: "以对比呈现当前判断。", emphasis: ["具体选择"], motion: "compare" },
    estimatedDurationSeconds: Number(end) - Number(start),
    startSeconds: Number(start),
    endSeconds: Number(end)
  }));
  const captions = beats.map((beat) => ({
    id: beat.id,
    beatId: beat.id,
    text: `判断 ${beat.order + 1} 的选择`,
    start: beat.startSeconds,
    end: beat.endSeconds,
    startSeconds: beat.startSeconds,
    endSeconds: beat.endSeconds
  }));
  await store.writeJson(projectId, "animation/remotion-props.json", {
    video: { title: "渲染测试", subtitle: "中文讲解", durationSeconds: 12.2 },
    scenes: [],
    timedVisualBeats: beats.map((beat) => ({ ...beat, narrationBeatId: beat.id, layout: "comparison", motion: "compare" })),
    captions
  });
  await store.writeJson(projectId, "voice/voice-timing.json", {
    sentences: captions
  });
  await store.writeJson(projectId, "voice/timed-narrative.json", { totalDurationSeconds: 12.2, timedBeats: beats });
  await writeFile(paths.file(projectId, `voice/voice.${audioFormat}`), "fake-audio");
  await store.writeJson(projectId, "research/sources.json", {
    sources: [{ url: "https://example.com/source" }]
  });
  await store.writeJson(projectId, "script/script.json", {
    title: "中文渲染测试",
    full_script: beats.map((beat) => beat.narration).join(""),
    chapters: [{ voiceover: beats.map((beat) => beat.narration).join("") }]
  });
  await store.writeJson(projectId, "script/narrative-timeline.json", {
    schemaVersion: "1.0",
    mode: "llm",
    publication: { status: "ready", reasons: [] },
    title: "中文渲染测试",
    hook: "先看经过来源核验的判断。",
    targetDurationSeconds: 12.2,
    estimatedDurationSeconds: 12.2,
    beats
  });
  await store.writeJson(projectId, "storyboard/storyboard.json", {
    scenes: [{ on_screen_text: ["测试画面"] }]
  });
  await store.writeJson(projectId, "subtitles/subtitles.json", {
    segments: captions
  });
  await store.writeJson(projectId, "animation/visual-qa.json", { passed: true, warnings: [] });
  return { paths, store, projectId };
}

function createRunner(
  fixture: Awaited<ReturnType<typeof createFixture>>,
  commandRunner: CommandRunner,
  statuses: RenderStatusRecord[]
) {
  const jobs = new LocalJobRunner(fixture.store, new LogWriter(fixture.paths));
  return new WorkflowRunner(fixture.store, jobs, ({ statusStore }) =>
    new RemotionFfmpegRenderExecutor({
      commandRunner,
      statusStore: {
        async save(record) {
          statuses.push(record);
          await statusStore.save(record);
        }
      },
      remotionCommand: "remotion-test",
      ffmpegCommand: "ffmpeg-test",
      ffprobeCommand: "ffprobe-test",
      durationToleranceSeconds: 0.5
    })
  );
}

describe("WorkflowRunner render integration", () => {
  it("executes the renderer with absolute paths and persists both videos plus canonical metadata", async () => {
    const fixture = await createFixture("aiff");
    const runnerCalls = new FakeCommandRunner(async (invocation) => {
      if (invocation.file === "remotion-test") await writeFile(invocation.args[3], "silent-video");
      if (invocation.file === "ffmpeg-test") await writeFile(invocation.args.at(-1)!, "final-video");
      return invocation.file === "ffprobe-test"
        ? { exitCode: 0, stdout: JSON.stringify({ format: { duration: "12.2" } }), stderr: "" }
        : { exitCode: 0, stdout: "", stderr: "" };
    });
    const statuses: RenderStatusRecord[] = [];
    const workflow = createRunner(fixture, runnerCalls, statuses);

    const state = await workflow.runStep(fixture.projectId, "render");

    assert.equal(state.render.status, "success");
    assert.deepEqual(runnerCalls.calls.map((call) => call.file), ["remotion-test", "ffmpeg-test", "ffprobe-test"]);
    const remotionCall = runnerCalls.calls[0];
    assert.equal(path.isAbsolute(remotionCall.args[1]), true);
    assert.equal(path.isAbsolute(remotionCall.args[3]), true);
    assert.ok(runnerCalls.calls[1].args.includes(fixture.paths.file(fixture.projectId, "voice/voice.aiff")));
    assert.equal(await readFile(fixture.paths.file(fixture.projectId, "render/final.mp4"), "utf8"), "final-video");
    assert.equal(await readFile(fixture.paths.file(fixture.projectId, "render/preview.mp4"), "utf8"), "final-video");
    assert.deepEqual(statuses.map((status) => status.status), ["validating", "rendering", "muxing", "verifying", "succeeded"]);

    const detail = await fixture.store.getProjectDetail(fixture.projectId);
    const renderStatus = detail.files["render/render-status.json"] as { ready?: boolean; output_asset?: { location?: { type?: string; path?: string } } };
    const finalAsset = detail.files["render/final-asset.json"] as { location?: { type?: string; path?: string }; sha256?: string };
    assert.equal(renderStatus.ready, true);
    assert.equal(finalAsset.location?.type, "local");
    assert.equal(path.isAbsolute(finalAsset.location?.path ?? ""), true);
    assert.match(finalAsset.sha256 ?? "", /^[a-f0-9]{64}$/u);

    await workflow.runStep(fixture.projectId, "quality");
    const qualityDetail = await fixture.store.getProjectDetail(fixture.projectId);
    const finalQA = qualityDetail.files["render/final-qa.json"] as { status?: string; findings?: unknown[] };
    assert.equal(finalQA.status, "approved");
    assert.deepEqual(finalQA.findings, []);
  });

  it("prefers a generated MP3 while retaining AIFF-only project compatibility", async () => {
    for (const audioFormat of ["mp3", "aiff"] as const) {
      const fixture = await createFixture(audioFormat);
      if (audioFormat === "mp3") {
        await writeFile(fixture.paths.file(fixture.projectId, "voice/voice.aiff"), "stale-audio");
      }
      const commandRunner = new FakeCommandRunner(async (invocation) => {
        if (invocation.file === "remotion-test") await writeFile(invocation.args[3], "silent-video");
        if (invocation.file === "ffmpeg-test") await writeFile(invocation.args.at(-1)!, "final-video");
        return invocation.file === "ffprobe-test"
          ? { exitCode: 0, stdout: JSON.stringify({ format: { duration: "12.2" } }), stderr: "" }
          : { exitCode: 0, stdout: "", stderr: "" };
      });
      const workflow = createRunner(fixture, commandRunner, []);

      const state = await workflow.runStep(fixture.projectId, "render");

      assert.equal(state.render.status, "success");
      assert.ok(commandRunner.calls[1].args.includes(fixture.paths.file(fixture.projectId, `voice/voice.${audioFormat}`)));
    }
  });

  it("persists a structured failure and routes targeted render rework through FinalQA", async () => {
    const fixture = await createFixture("aiff");
    const commandRunner = new FakeCommandRunner(async () => ({ exitCode: 17, stdout: "", stderr: "render crashed" }));
    const statuses: RenderStatusRecord[] = [];
    const workflow = createRunner(fixture, commandRunner, statuses);

    const state = await workflow.runStep(fixture.projectId, "render");

    assert.equal(state.render.status, "failed");
    assert.deepEqual(statuses.map((status) => status.status), ["validating", "rendering", "failed"]);
    const detail = await fixture.store.getProjectDetail(fixture.projectId);
    const renderStatus = detail.files["render/render-status.json"] as {
      status?: string;
      ready?: boolean;
      error?: { code?: string; message?: string };
      error_details?: Record<string, unknown>;
    };
    assert.equal(renderStatus.status, "failed");
    assert.equal(renderStatus.ready, false);
    assert.equal(renderStatus.error?.code, "COMMAND_FAILED");
    assert.match(renderStatus.error?.message ?? "", /render crashed/u);
    assert.equal(renderStatus.error_details?.exitCode, 17);

    await workflow.runStep(fixture.projectId, "quality");
    const qualityDetail = await fixture.store.getProjectDetail(fixture.projectId);
    const finalQA = qualityDetail.files["render/final-qa.json"] as {
      status?: string;
      findings?: Array<{ category?: string; severity?: string }>;
      reworkDecisions?: Array<{ ownerAgentId?: string; targetIds?: string[] }>;
    };
    assert.equal(finalQA.status, "rework_required");
    assert.ok(finalQA.findings?.some((finding) => finding.category === "render" && finding.severity === "blocker"));
    assert.ok(finalQA.reworkDecisions?.some((decision) => decision.ownerAgentId === "render-executor" && decision.targetIds?.includes("render/final.mp4")));
  });
});
