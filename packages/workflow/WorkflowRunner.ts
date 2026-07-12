import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { copyFile } from "node:fs/promises";
import path from "node:path";
import { AssetIntakeService } from "@hot-explainer/asset-intake";
import { FileAssetRepository } from "@hot-explainer/assets";
import type { CandidateSource, NarrativeTimeline, ProjectDetail, ProjectRequest, StepName } from "@hot-explainer/shared";
import { WORKFLOW_STEPS } from "@hot-explainer/shared";
import { FileProjectStore, ProjectPaths } from "@hot-explainer/storage";
import { LLMCallLogger } from "@hot-explainer/llm";
import {
  createDefaultVoiceRegistry,
  TimelineVoiceDirector,
  subtitleSegmentsToSrt,
  subtitleSegmentsToVtt
} from "@hot-explainer/voice-runtime";
import {
  RemotionFfmpegRenderExecutor,
  RenderExecutionError,
  buildFinalQAReport,
  type FinalQACategory,
  type FinalQAFinding,
  type RenderExecutor,
  type RenderStatusRecord,
  type RenderStatusStore
} from "@hot-explainer/render-runtime";
import {
  describeRemotionCode,
  discoverCandidates,
  generateInsight,
  generateStoryboard,
  planAnimation,
  planValidatedShots,
  researchSources,
  resolveVoiceConfiguration,
  scoreProject,
  understandVideos,
  writeScript
} from "@hot-explainer/agents";
import { LocalJobRunner } from "./LocalJobRunner";

export interface RenderExecutorFactoryContext {
  paths: ProjectPaths;
  statusStore: RenderStatusStore;
}

export type RenderExecutorFactory = (context: RenderExecutorFactoryContext) => RenderExecutor;

const createDefaultRenderExecutor: RenderExecutorFactory = ({ paths, statusStore }) =>
  new RemotionFfmpegRenderExecutor({
    statusStore,
    remotionCommand: paths.workspaceFile("node_modules/.bin/remotion"),
    browserExecutable: findBrowserExecutable(),
    concurrency: 1,
    durationToleranceSeconds: 3
  });

function findBrowserExecutable() {
  const candidates = [
    process.env.REMOTION_BROWSER_EXECUTABLE,
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/Applications/Chromium.app/Contents/MacOS/Chromium",
    "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge"
  ].filter((candidate): candidate is string => Boolean(candidate));
  return candidates.find((candidate) => existsSync(candidate));
}

export class WorkflowRunner {
  constructor(
    private store = new FileProjectStore(),
    private jobs = new LocalJobRunner(store),
    private renderExecutorFactory: RenderExecutorFactory = createDefaultRenderExecutor
  ) {}

  async runAll(projectId: string) {
    for (const step of WORKFLOW_STEPS) {
      if (step === "intake") continue;
      await this.runStep(projectId, step);
    }
    return this.store.getProject(projectId);
  }

  async runStep(projectId: string, step: StepName) {
    return this.jobs.run(projectId, step, async () => {
      const project = await this.store.getProjectDetail(projectId);
      const request = project.request;

      if (step === "discovery") {
        const discovery = await discoverCandidates(request);
        const { internal, ...creatorResult } = discovery;
        await this.store.writeJson(projectId, "discovery/candidates.json", creatorResult);
        await this.store.writeJson(projectId, "logs/discovery-diagnostics.json", internal);
        await this.store.writeJson(projectId, "discovery/selected-sources.json", { selected_sources: discovery.candidates.slice(0, 3).map((item) => item.id) });
        return;
      }

      if (step === "research") {
        const candidates = this.readCandidates(project.files["discovery/candidates.json"]);
        const research = await researchSources(request, candidates);
        let uploadedAssets: Awaited<ReturnType<AssetIntakeService["inspect"]>> | undefined;
        if (request.source_asset_ids?.length) {
          const repositoryRoot = path.join(this.store.projectPaths().storageDir, "asset-library");
          uploadedAssets = await new AssetIntakeService(new FileAssetRepository(repositoryRoot), repositoryRoot)
            .inspect(projectId, request.source_asset_ids);
          await this.store.writeJson(projectId, "research/uploaded-assets.json", uploadedAssets);
        }
        await this.store.writeJson(projectId, "research/sources.json", { sources: research.sources });
        await this.store.writeJson(projectId, "research/transcripts.json", { transcripts: research.transcripts });
        await this.store.writeJson(projectId, "research/comments.json", { comments: research.comments });
        const uploadNotes = uploadedAssets?.combinedText
          ? `\n\n## 用户上传素材摘录\n\n${uploadedAssets.combinedText.slice(0, 20_000)}`
          : "";
        await this.store.writeText(projectId, "research/notes.md", `${research.notes}${uploadNotes}`);
        await this.store.writeJson(projectId, "research/research-summary.json", {
          ...research.summary,
          uploaded_assets: uploadedAssets?.assets ?? []
        });
        return;
      }

      if (step === "insight") {
        const sources = ((project.files["research/sources.json"] as { sources?: unknown[] } | undefined)?.sources ?? []) as Parameters<typeof understandVideos>[1];
        const transcripts = ((project.files["research/transcripts.json"] as { transcripts?: unknown[] } | undefined)?.transcripts ?? []) as Parameters<typeof understandVideos>[2];
        const logger = new LLMCallLogger(this.store.projectPaths().file(projectId, "logs/llm-calls.jsonl"));
        const understanding = await understandVideos(request, sources, transcripts, logger);
        await this.store.writeJson(projectId, "research/video-understanding.json", understanding);
        await this.store.writeJson(projectId, "insights/insight.json", generateInsight(request, understanding));
        return;
      }

      if (step === "script") {
        const insight = (project.files["insights/insight.json"] ?? {}) as Parameters<typeof writeScript>[0]["insight"];
        const sources = ((project.files["research/sources.json"] as { sources?: Parameters<typeof writeScript>[0]["sources"] } | undefined)?.sources ?? []);
        const logger = new LLMCallLogger(this.store.projectPaths().file(projectId, "logs/llm-calls.jsonl"));
        const script = await writeScript({ request, insight, sources }, { logger });
        await this.store.writeJson(projectId, "script/narrative-timeline.json", script.timeline);
        await this.store.writeText(projectId, "script/script.md", script.markdown);
        await this.store.writeJson(projectId, "script/script.json", script.legacy.json);
        await this.store.writeJson(projectId, "script/hook-options.json", script.hooks);
        await this.store.writeText(projectId, "script/publish-copy.md", script.publishCopy);
        return;
      }

      if (step === "storyboard") {
        const timeline = project.files["script/narrative-timeline.json"] as NarrativeTimeline | undefined;
        const script = (project.files["script/script.json"] ?? {}) as { title?: string; chapters?: Parameters<typeof generateStoryboard>[0]["chapters"] };
        const storyboard = generateStoryboard(timeline ? { title: script.title, timeline } : { title: script.title, chapters: script.chapters ?? [] });
        await this.store.writeJson(projectId, "storyboard/storyboard.json", storyboard.json);
        await this.store.writeText(projectId, "storyboard/storyboard.md", storyboard.markdown);
        return;
      }

      if (step === "animation") {
        const storyboard = (project.files["storyboard/storyboard.json"] ?? {}) as Parameters<typeof planValidatedShots>[0];
        const script = (project.files["script/script.json"] ?? {}) as { title?: string };
        const animation = planAnimation(storyboard, script.title, request.subtitle_style);
        const visual = planValidatedShots(storyboard);
        await this.store.writeJson(projectId, "animation/generation-contract.json", animation.generationContract);
        await this.store.writeJson(projectId, "animation/remotion-props.json", animation.props);
        await this.store.writeJson(projectId, "animation/motion-canvas-plan.json", animation.motionCanvasPlan);
        await this.store.writeJson(projectId, "animation/style-guide.json", animation.styleGuide);
        await this.store.writeJson(projectId, "animation/shot-plan.json", visual.shotPlan);
        await this.store.writeJson(projectId, "animation/visual-qa.json", combineVisualQa(visual));
        return;
      }

      if (step === "remotion-code") {
        await this.store.writeText(projectId, "animation/generated-components/README.md", describeRemotionCode());
        return;
      }

      if (step === "voice") {
        const timeline = project.files["script/narrative-timeline.json"] as NarrativeTimeline | undefined;
        if (!timeline?.beats?.length || timeline.publication.status !== "ready") {
          throw new Error("脚本尚未通过内容审校，不能生成正式配音或成片。");
        }
        const paths = this.store.projectPaths();
        const configuration = resolveVoiceConfiguration(request);
        const voice = await new TimelineVoiceDirector({ registry: createDefaultVoiceRegistry() }).direct({
          beats: timeline.beats,
          voice: {
            provider: configuration.provider,
            voiceId: configuration.voice,
            speed: Number(configuration.speed),
            style: configuration.style,
            pitch: configuration.pitch,
            volume: configuration.volume,
            developmentFallback: configuration.development_fallback
          },
          outputDirectory: paths.file(projectId, "voice/beats"),
          combinedOutputPath: paths.file(projectId, "voice/voice.mp3"),
          maxCaptionChars: request.subtitle_style?.max_chars ?? 22
        });
        const actualStoryboard = generateStoryboard({
          title: timeline.title,
          timeline: {
            ...timeline,
            beats: timeline.beats.map((beat) => {
              const timing = voice.timedBeats.find((candidate) => candidate.id === beat.id);
              return { ...beat, startSeconds: timing?.startSeconds, endSeconds: timing?.endSeconds };
            })
          }
        });
        const visual = planValidatedShots(actualStoryboard.json);
        const animation = planAnimation(
          { ...actualStoryboard.json, captions: voice.captions },
          timeline.title,
          request.subtitle_style
        );
        const props = {
          ...animation.props,
          video: { ...animation.props.video, durationSeconds: voice.totalDurationSeconds },
          timedBeats: voice.timedBeats,
          captions: voice.captions
        };
        await this.store.writeJson(projectId, "storyboard/storyboard.json", actualStoryboard.json);
        await this.store.writeText(projectId, "storyboard/storyboard.md", actualStoryboard.markdown);
        await this.store.writeJson(projectId, "animation/remotion-props.json", props);
        await this.store.writeJson(projectId, "animation/shot-plan.json", visual.shotPlan);
        await this.store.writeJson(projectId, "animation/visual-qa.json", combineVisualQa(visual));
        await this.store.writeText(projectId, "voice/tts-input.txt", timeline.fullScript);
        await this.store.writeJson(projectId, "voice/timed-narrative.json", voice);
        await this.store.writeJson(projectId, "voice/voice-timing.json", {
          provider: configuration.provider,
          voice: configuration.voice,
          style: configuration.style,
          measured_duration_seconds: voice.totalDurationSeconds,
          sentences: voice.captions,
          timed_beats: voice.timedBeats,
          authoritative: true
        });
        await this.store.writeJson(projectId, "voice/tts-plan.json", configuration);
        await this.store.writeJson(projectId, "subtitles/subtitles.json", { language: "zh-CN", segments: voice.captions, authoritative: true });
        await this.store.writeText(projectId, "subtitles/subtitles.srt", subtitleSegmentsToSrt(voice.captions));
        await this.store.writeText(projectId, "subtitles/subtitles.vtt", subtitleSegmentsToVtt(voice.captions));
        await this.store.writeJson(projectId, "voice/voice-status.json", {
          generated: true,
          provider: configuration.provider,
          voice: configuration.voice,
          format: "mp3",
          audio_file: "voice/voice.mp3",
          measured_duration_seconds: voice.totalDurationSeconds,
          authoritative_timing: true
        });
        return;
      }

      if (step === "render") {
        await this.executeRender(projectId, project);
        return;
      }

      if (step === "quality") {
        const score = scoreProject(project);
        await this.store.writeJson(projectId, "insights/score.json", score);
        const renderStatus = (project.files["render/render-status.json"] ?? {}) as RenderCompatibilityStatus;
        const report = buildFinalQAReport({
          projectId,
          renderId: renderStatus.renderId ?? renderStatus.render_id ?? legacyRenderId(projectId),
          findings: createQualityFindings(renderStatus, score)
        });
        await this.store.writeJson(projectId, "render/final-qa.json", report);
        return;
      }
    });
  }

  private readCandidates(value: unknown): CandidateSource[] {
    const candidates = (value as { candidates?: CandidateSource[] } | undefined)?.candidates;
    return candidates ?? [];
  }

  private async executeRender(projectId: string, project: ProjectDetail) {
    const paths = this.store.projectPaths();
    const propsPath = paths.file(projectId, "animation/remotion-props.json");
    const mp3Path = paths.file(projectId, "voice/voice.mp3");
    const aiffPath = paths.file(projectId, "voice/voice.aiff");
    const audioPath = existsSync(mp3Path) ? mp3Path : aiffPath;
    const finalPath = paths.file(projectId, "render/final.mp4");
    const previewPath = paths.file(projectId, "render/preview.mp4");
    const idSuffix = createHash("sha256").update(`${projectId}:${Date.now()}`).digest("hex").slice(0, 20);
    const renderId = `render-${idSuffix}`;
    const expectedDurationSeconds = expectedDuration(project);
    const statusStore = new ProjectRenderStatusStore(this.store, projectId, {
      propsPath,
      audioPath,
      previewPath,
      finalPath
    });
    const executor = this.renderExecutorFactory({ paths, statusStore });

    try {
      const result = await executor.execute({
        renderId,
        projectId,
        compositionId: "TechExplainerLandscapeTemplate",
        entryPoint: paths.workspaceFile("packages/remotion/entry.ts"),
        propsPath,
        audioPath,
        outputPath: finalPath,
        expectedDurationSeconds,
        outputAssetId: `asset-final-${idSuffix}`
      });
      await copyFile(finalPath, previewPath);
      await this.store.writeJson(projectId, "render/final-asset.json", result.outputAsset);
      await this.store.writeJson(projectId, "render/render-status.json", {
        renderId: result.renderId,
        render_id: result.renderId,
        projectId: result.projectId,
        status: "succeeded",
        progress: 1,
        ready: true,
        props_ready: true,
        audio_ready: true,
        ffmpeg_ready: true,
        outputPath: finalPath,
        preview_file: "render/preview.mp4",
        final_file: "render/final.mp4",
        expectedDurationSeconds: result.expectedDurationSeconds,
        durationSeconds: result.durationSeconds,
        durationDeltaSeconds: result.durationDeltaSeconds,
        output_asset: result.outputAsset,
        updatedAt: new Date().toISOString()
      });
    } catch (error) {
      const failure = renderFailure(error);
      await this.store.writeJson(projectId, "render/render-status.json", {
        renderId,
        render_id: renderId,
        projectId,
        status: "failed",
        progress: 1,
        ready: false,
        props_ready: existsSync(propsPath),
        audio_ready: existsSync(audioPath),
        ffmpeg_ready: failure.code !== "COMMAND_FAILED" || !failure.message.toLowerCase().includes("ffmpeg"),
        outputPath: finalPath,
        preview_file: "render/preview.mp4",
        final_file: "render/final.mp4",
        expectedDurationSeconds,
        error: { code: failure.code, message: failure.message },
        error_details: failure.details,
        updatedAt: new Date().toISOString()
      });
      throw error;
    }
  }
}

function combineVisualQa(visual: ReturnType<typeof planValidatedShots>) {
  const base = visual.qa as unknown as { passed?: boolean; warnings?: unknown[]; [key: string]: unknown };
  const timelineIssues = visual.timelineQa.issues;
  return {
    ...base,
    passed: base.passed !== false && visual.timelineQa.pass,
    warnings: [...(base.warnings ?? []), ...timelineIssues.filter((issue) => issue.severity === "warning")],
    errors: timelineIssues.filter((issue) => issue.severity === "error"),
    timeline: visual.timelineQa
  };
}

interface RenderPathSet {
  propsPath: string;
  audioPath: string;
  previewPath: string;
  finalPath: string;
}

interface RenderCompatibilityStatus {
  renderId?: string;
  render_id?: string;
  status?: string;
  ready?: boolean;
  error?: { code?: string; message?: string };
}

class ProjectRenderStatusStore implements RenderStatusStore {
  constructor(
    private readonly store: FileProjectStore,
    private readonly projectId: string,
    private readonly paths: RenderPathSet
  ) {}

  async save(record: RenderStatusRecord) {
    const commandFailed = record.error?.code === "COMMAND_FAILED";
    const ffmpegFailed = commandFailed && record.error?.message.toLowerCase().includes("ffmpeg");
    await this.store.writeJson(this.projectId, "render/render-status.json", {
      ...record,
      render_id: record.renderId,
      ready: record.status === "succeeded",
      props_ready: existsSync(this.paths.propsPath),
      audio_ready: existsSync(this.paths.audioPath),
      ffmpeg_ready: !ffmpegFailed,
      preview_file: "render/preview.mp4",
      final_file: "render/final.mp4"
    });
  }
}

function expectedDuration(project: ProjectDetail) {
  const canonical = (project.files["voice/timed-narrative.json"] ?? {}) as { totalDurationSeconds?: number };
  const canonicalDuration = Number(canonical.totalDurationSeconds);
  if (Number.isFinite(canonicalDuration) && canonicalDuration > 0) return canonicalDuration;

  const timing = (project.files["voice/voice-timing.json"] ?? {}) as { sentences?: Array<{ end?: number }> };
  const timedEnd = Math.max(0, ...(timing.sentences ?? []).map((sentence) => Number(sentence.end) || 0));
  if (timedEnd > 0) return timedEnd;

  const props = (project.files["animation/remotion-props.json"] ?? {}) as { video?: { durationSeconds?: number } };
  const propsDuration = Number(props.video?.durationSeconds);
  if (Number.isFinite(propsDuration) && propsDuration > 0) return propsDuration;

  const requestDuration = Number.parseInt(project.request.duration, 10) * 60;
  return requestDuration > 0 ? requestDuration : 300;
}

function renderFailure(error: unknown) {
  if (error instanceof RenderExecutionError) {
    return { code: error.code, message: error.message, details: error.details ?? {} };
  }
  return {
    code: "RENDER_FAILED",
    message: error instanceof Error ? error.message : String(error),
    details: {}
  };
}

function legacyRenderId(projectId: string) {
  return `render-legacy-${createHash("sha256").update(projectId).digest("hex").slice(0, 16)}`;
}

function createQualityFindings(
  renderStatus: RenderCompatibilityStatus,
  score: ReturnType<typeof scoreProject>
): FinalQAFinding[] {
  const findings: FinalQAFinding[] = [];
  if (renderStatus.status === "failed" || !renderStatus.ready) {
    findings.push({
      id: "qa-render-output",
      category: "render",
      severity: "blocker",
      message: renderStatus.error?.message ?? "最终视频尚未通过渲染校验。",
      target: { type: "asset", id: "render/final.mp4" },
      suggestedAction: "由 RenderExecutor 修复命中的渲染阶段后重新导出并复检时长。"
    });
  }

  for (const [index, problem] of score.problems.entries()) {
    const category = categoryForProblem(problem);
    findings.push({
      id: `qa-score-${index + 1}`,
      category,
      severity: category === "facts" || category === "script" ? "major" : "minor",
      message: problem,
      target: targetForCategory(category),
      suggestedAction: actionForCategory(category)
    });
  }
  return findings;
}

function categoryForProblem(problem: string): FinalQACategory {
  if (/来源|链接|证据/u.test(problem)) return "facts";
  if (/脚本|文案|英文|叙事|口播内容|内容节拍/u.test(problem)) return "script";
  if (/字幕/u.test(problem)) return "subtitle";
  if (/配音|旁白|音频/u.test(problem)) return "audio";
  if (/动画|分镜|Remotion|画面/u.test(problem)) return "visual";
  return "render";
}

function targetForCategory(category: FinalQACategory): FinalQAFinding["target"] {
  const targets: Record<FinalQACategory, FinalQAFinding["target"]> = {
    audio: { type: "asset", id: "voice" },
    visual: { type: "scene", id: "storyboard" },
    render: { type: "asset", id: "render/final.mp4" },
    subtitle: { type: "subtitle", id: "subtitles" },
    facts: { type: "claim", id: "research-evidence" },
    script: { type: "scriptSection", id: "script" }
  };
  return targets[category];
}

function actionForCategory(category: FinalQACategory) {
  const actions: Record<FinalQACategory, string> = {
    audio: "由 VoiceDirector 重新生成或校验配音文件。",
    visual: "由 VisualDirector 修复分镜或 Remotion props。",
    render: "由 RenderExecutor 重新执行渲染、合成和探测。",
    subtitle: "由 SubtitleAligner 修复字幕内容与时间轴。",
    facts: "由 FactChecker 补齐可追溯来源并重新核验主张。",
    script: "由 Writer 根据命中段落定向改写，随后交给 ScriptCritic 复审。"
  };
  return actions[category];
}
