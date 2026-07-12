"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Player } from "@remotion/player";
import { TechExplainerLandscapeTemplate, type TemplateProps } from "@hot-explainer/remotion";
import {
  ArrowRight,
  CirclePlay,
  FileText,
  Film,
  Flame,
  Layers3,
  MonitorPlay,
  Palette,
  Play,
  Search,
  Settings2,
  Sparkles,
  Type,
  Volume2,
  Wand2
} from "lucide-react";
import type { ProjectDetail, ProjectSummary, StepName, WorkflowState } from "@hot-explainer/shared";
import { FileUploadInput, IntakeModeSelector, type EntryMode } from "../features/intake";
import { cn } from "../lib/cn";

type StageId = "sources" | "insight" | "script" | "animation" | "delivery";

type PulseStep = {
  id: StageId;
  title: string;
  caption: string;
  steps: StepName[];
  icon: typeof Search;
};

type VoiceStyle = "neutral" | "professional" | "warm" | "energetic" | "calm";

type VoiceChoice = {
  id: string;
  provider: "edge-tts";
  label: string;
  note: string;
  preview: string;
};

const voiceChoices: VoiceChoice[] = [
  { id: "zh-CN-XiaoxiaoNeural", provider: "edge-tts", label: "晓晓", note: "自然普通话女声", preview: "清晰、自然，适合知识讲解" },
  { id: "zh-CN-YunxiNeural", provider: "edge-tts", label: "云希", note: "沉稳普通话男声", preview: "克制、清楚，适合深度拆解" },
  { id: "zh-HK-HiuMaanNeural", provider: "edge-tts", label: "晓曼", note: "自然粤语女声", preview: "亲切、有节奏，适合轻松分享" },
  { id: "zh-TW-HsiaoChenNeural", provider: "edge-tts", label: "曉臻", note: "自然台湾女声", preview: "温和、舒缓，适合娓娓道来" }
];

const voiceStyleChoices: Array<{ id: VoiceStyle; label: string }> = [
  { id: "professional", label: "专业讲解" },
  { id: "warm", label: "温和分享" },
  { id: "energetic", label: "轻快有劲" },
  { id: "calm", label: "沉稳克制" },
  { id: "neutral", label: "自然中性" }
];

const subtitleColors = ["#111827", "#2454a6", "#7c2d12", "#ffffff"];

const productionSteps: PulseStep[] = [
  { id: "sources", title: "找灵感", caption: "看看值得讲的素材", steps: ["discovery", "research"], icon: Search },
  { id: "insight", title: "定角度", caption: "提炼原创观点", steps: ["insight"], icon: Flame },
  { id: "script", title: "写故事", caption: "整理口播文案", steps: ["script"], icon: FileText },
  { id: "animation", title: "设计画面", caption: "把故事变成镜头", steps: ["storyboard", "animation", "remotion-code"], icon: Layers3 },
  { id: "delivery", title: "准备发布", caption: "配音、字幕与成片", steps: ["voice", "render", "quality"], icon: Film }
];

export function StudioShell() {
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [selectedId, setSelectedId] = useState("");
  const [project, setProject] = useState<ProjectDetail | null>(null);
  const [busy, setBusy] = useState("");
  const [entryMode, setEntryMode] = useState<EntryMode>("idea");
  const [idea, setIdea] = useState("智能体工具");
  const [sourceLink, setSourceLink] = useState("");
  const [sourceFile, setSourceFile] = useState<File | null>(null);
  const [activeStage, setActiveStage] = useState<StageId>("sources");
  const [voiceId, setVoiceId] = useState(voiceChoices[0]!.id);
  const [voiceStyle, setVoiceStyle] = useState<VoiceStyle>("professional");
  const [voiceSpeed, setVoiceSpeed] = useState("1.05");
  const [availableVoiceKeys, setAvailableVoiceKeys] = useState<Set<string> | null>(null);
  const [subtitleMaxChars, setSubtitleMaxChars] = useState(22);
  const [subtitleFontSize, setSubtitleFontSize] = useState(44);
  const [subtitleColor, setSubtitleColor] = useState("#111827");

  useEffect(() => {
    void refreshProjects();
  }, []);

  useEffect(() => {
    void requestJson<{ capabilities: Array<{ providerId: string; available: boolean; voices: Array<{ id: string }> }> }>("/api/voice/preview")
      .then(({ capabilities }) => {
        const ids = new Set(
          capabilities
            .filter((item) => item.providerId === "edge-tts" && item.available)
            .flatMap((item) => item.voices.map((voiceItem) => `${item.providerId}:${voiceItem.id}`))
        );
        setAvailableVoiceKeys(ids);
        const first = voiceChoices.find((choice) => ids.has(`${choice.provider}:${choice.id}`));
        if (first) setVoiceId((current) => ids.has(`edge-tts:${current}`) ? current : first.id);
      })
      .catch(() => setAvailableVoiceKeys(null));
  }, []);

  useEffect(() => {
    if (selectedId) void refreshProject(selectedId);
  }, [selectedId]);

  const selectedProject = useMemo(() => projects.find((item) => item.manifest.project_id === selectedId), [projects, selectedId]);
  const script = project ? getScript(project) : { title: "", hook: "", chapters: [] };
  const scenes = project ? getScenes(project) : [];
  const animationProps = project ? getAnimationProps(project) : null;
  const renderStatus = (project?.files["render/render-status.json"] ?? {}) as { ready?: boolean };
  const candidates = project ? getCandidates(project) : [];
  const transcripts = project ? getTranscriptMap(project) : new Map<string, TranscriptTrace>();
  const insight = project ? getInsight(project) : {};
  const understanding = project ? getUnderstanding(project) : null;
  const visibleVoiceChoices = availableVoiceKeys === null ? voiceChoices : voiceChoices.filter((choice) => availableVoiceKeys.has(`${choice.provider}:${choice.id}`));
  const selectedVoice = visibleVoiceChoices.find((choice) => choice.id === voiceId) ?? voiceChoices[0]!;
  const activeInput = entryMode === "idea" ? idea.trim() : entryMode === "link" ? sourceLink.trim() : sourceFile?.name ?? "";
  const draftLabel = entryMode === "idea" ? idea : entryMode === "link" ? sourceLink ? "链接解析任务" : "粘贴链接解析" : sourceFile?.name ?? "上传文件解读";
  const displayTopic = toDisplayChinese(script.title || project?.request.topic || project?.manifest.name || selectedProject?.manifest.name || draftLabel);
  const displayProjectName = toDisplayChinese(project?.request.topic || project?.manifest.name || selectedProject?.manifest.name || draftLabel);
  const voiceSampleText = (script.chapters[0]?.voiceover || `这是一支关于${displayTopic}的原创讲解。我们会用真实证据，把复杂问题讲得清楚、自然、有节奏。`).slice(0, 320);

  async function refreshProjects() {
    try {
      const data = await requestJson<{ projects: ProjectSummary[] }>("/api/projects");
      setProjects(data.projects);
      if (!selectedId && data.projects[0]) setSelectedId(data.projects[0].manifest.project_id);
    } catch (error) {
      console.error("无法读取项目列表", error);
    }
  }

  async function refreshProject(projectId: string) {
    try {
      const data = await requestJson<{ project: ProjectDetail }>(`/api/projects/${projectId}`);
      setProject(data.project);
    } catch (error) {
      console.error("无法读取项目详情", error);
    }
  }

  async function createProject() {
    const input = activeInput || (entryMode === "idea" ? "智能体工具" : "");
    if (!input) return;
    if (entryMode === "link" && !isHttpUrl(input)) {
      return;
    }
    setBusy("create");
    try {
      const topic = entryMode === "idea" ? input : entryMode === "link" ? inferLinkLabel(input) : input.replace(/\.[^.]+$/u, "");
      const data = await requestJson<{ project: ProjectSummary }>("/api/projects", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: entryMode === "idea" ? input : entryMode === "link" ? `链接解析：${topic}` : `文件解读：${input}`,
          topic,
          source_url: entryMode === "link" ? input : undefined,
          target_platform: "B站",
          duration: "5分钟",
          language: "中文",
          style: "技术解释",
          persona: "懂技术的朋友",
          time_range: "最近30天",
          source_platforms: ["YouTube", "TikTok", "Instagram", "X", "B站", "抖音", "GitHub", "Product Hunt", "Hacker News", "Web"],
          output_format: "landscape_16_9",
          full_animation: true,
          voice: {
            provider: selectedVoice.provider,
            voice: selectedVoice.id,
            speed: voiceSpeed,
            style: voiceStyle,
            pitch: "0Hz",
            volume: "+0%",
            development_fallback: false
          },
          subtitle_style: {
            max_chars: subtitleMaxChars,
            font_size: subtitleFontSize,
            color: subtitleColor,
            background: subtitleColor === "#ffffff" ? "rgba(17,24,39,.70)" : "rgba(255,250,241,.72)"
          }
        })
      });
      if (entryMode === "file" && sourceFile) {
        const form = new FormData();
        form.append("file", sourceFile);
        await requestJson<{ asset: { assetId: string } }>(`/api/projects/${data.project.manifest.project_id}/assets`, {
          method: "POST",
          body: form
        });
      }
      setSelectedId(data.project.manifest.project_id);
      await refreshProjects();
      await refreshProject(data.project.manifest.project_id);
      setActiveStage("sources");
    } catch (error) {
      console.error("无法创建项目", error);
    } finally {
      setBusy("");
    }
  }

  async function runAll() {
    if (!project) return;
    setBusy("workflow");
    try {
      const data = await requestJson<{ project: ProjectDetail }>("/api/workflow", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ projectId: project.manifest.project_id })
      });
      setProject(data.project);
      await refreshProjects();
    } catch (error) {
      console.error("无法完成制作", error);
    } finally {
      setBusy("");
    }
  }

  async function runThroughStage(stage: StageId) {
    if (!project) {
      return;
    }
    const stageIndex = productionSteps.findIndex((item) => item.id === stage);
    const steps = productionSteps.slice(0, stageIndex + 1).flatMap((item) => item.steps);
    setBusy(`stage:${stage}`);
    try {
      let latest = project;
      for (const step of steps) {
        const data = await requestJson<{ project: ProjectDetail }>(`/api/projects/${project.manifest.project_id}/step`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ step })
        });
        latest = data.project;
      }
      setProject(latest);
      await refreshProjects();
    } catch (error) {
      console.error("无法完成当前制作环节", error);
    } finally {
      setBusy("");
    }
  }

  return (
    <main className="min-h-screen bg-[#14120f] text-[#181611] xl:h-screen xl:overflow-hidden">
      <div className="fixed inset-0 -z-10 bg-[radial-gradient(circle_at_18%_10%,rgba(62,116,255,.32),transparent_28%),radial-gradient(circle_at_82%_0%,rgba(255,119,68,.28),transparent_30%),linear-gradient(135deg,#14120f_0%,#1c1714_42%,#282115_100%)]" />
      <div className="fixed inset-0 -z-10 opacity-[.14] [background-image:linear-gradient(rgba(255,255,255,.18)_1px,transparent_1px),linear-gradient(90deg,rgba(255,255,255,.18)_1px,transparent_1px)] [background-size:44px_44px]" />

      <header className="h-[74px] border-b border-white/10 bg-[#14120f]/86 px-4 text-white backdrop-blur-xl sm:px-5">
        <div className="mx-auto flex h-full max-w-[1680px] items-center justify-between gap-4">
          <div className="flex min-w-0 items-center gap-3">
            <div className="grid h-11 w-11 place-items-center rounded-2xl bg-[#f8efe0] text-[#17130f] shadow-[0_18px_60px_rgba(248,239,224,.18)]">
              <MonitorPlay className="h-6 w-6" />
            </div>
            <div className="min-w-0">
              <div className="truncate text-[15px] font-black tracking-[-0.02em] sm:text-[17px]">全动画解读智能体</div>
              <div className="hidden text-xs font-semibold text-white/48 sm:block">输入想法、链接或文件 → 理解素材 → 写脚本 → 生成完整动画视频</div>
            </div>
          </div>

          <div className="hidden min-w-0 flex-1 items-center justify-center gap-2 px-5 lg:flex">
            {productionSteps.map((item) => (
              <button
                key={item.id}
                onClick={() => setActiveStage(item.id)}
                className={cn(
                  "h-10 rounded-full px-4 text-xs font-black transition",
                  activeStage === item.id ? "bg-[#f8efe0] text-[#17130f]" : "border border-white/10 bg-white/7 text-white/58 hover:text-white"
                )}
              >
                {item.title}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-3">
            <button
              onClick={project ? runAll : createProject}
              disabled={Boolean(busy)}
              className="inline-flex h-10 shrink-0 items-center gap-2 whitespace-nowrap rounded-2xl bg-[#f8efe0] px-3 text-xs font-black text-[#17130f] shadow-[0_18px_50px_rgba(248,239,224,.18)] disabled:opacity-50 sm:h-11 sm:px-4 sm:text-sm"
            >
              <CirclePlay className="h-4 w-4" />
              {project ? "一键完成制作" : "创建作品"}
            </button>
          </div>
        </div>
      </header>

      <section className="mx-auto grid max-w-[1680px] grid-cols-1 gap-4 p-4 xl:h-[calc(100vh-74px)] xl:grid-cols-[316px_minmax(0,1fr)_430px]">
        <aside className="studio-scroll flex min-h-0 flex-col gap-4 overflow-y-auto pr-1">
          <div className="shrink-0 rounded-[30px] border border-white/12 bg-[#f6ead7] p-4 shadow-[0_24px_90px_rgba(0,0,0,.24)]">
            <div className="inline-flex items-center gap-2 rounded-full border border-[#d5c2a9] bg-white/48 px-3 py-1.5 text-xs font-black text-[#6a4b2a]">
              <Sparkles className="h-4 w-4 text-[#ff7448]" />
              选择入口
            </div>
            <IntakeModeSelector mode={entryMode} onChange={setEntryMode} />
            <div className="mt-3 rounded-[22px] bg-white p-3">
              {entryMode === "idea" ? (
                <div className="flex gap-2">
                  <Search className="mt-3 h-5 w-5 shrink-0 text-[#2f74ff]" />
                  <textarea
                    value={idea}
                    onChange={(event) => setIdea(event.target.value)}
                    className="h-[86px] min-w-0 flex-1 resize-none bg-transparent py-2 text-lg font-black leading-7 text-[#15110d] outline-none placeholder:text-[#a49380]"
                    placeholder="比如：做一期讲智能体工具如何帮人省时间的视频"
                  />
                </div>
              ) : entryMode === "link" ? (
                <div className="flex gap-2">
                  <Layers3 className="mt-3 h-5 w-5 shrink-0 text-[#2f74ff]" />
                  <textarea
                    value={sourceLink}
                    onChange={(event) => setSourceLink(event.target.value)}
                    className="h-[86px] min-w-0 flex-1 resize-none bg-transparent py-2 text-base font-black leading-7 text-[#15110d] outline-none placeholder:text-[#a49380]"
                    placeholder="粘贴 YouTube / TikTok / X / Instagram / B站 / 抖音链接"
                  />
                </div>
              ) : (
                <FileUploadInput file={sourceFile} onFileChange={setSourceFile} />
              )}
            </div>
            <OutputSettings
              voice={selectedVoice}
              voiceChoices={visibleVoiceChoices}
              voiceStyle={voiceStyle}
              voiceSpeed={voiceSpeed}
              sampleText={voiceSampleText}
              subtitleMaxChars={subtitleMaxChars}
              subtitleFontSize={subtitleFontSize}
              subtitleColor={subtitleColor}
              onVoiceChange={setVoiceId}
              onVoiceStyleChange={setVoiceStyle}
              onVoiceSpeedChange={setVoiceSpeed}
              onMaxCharsChange={setSubtitleMaxChars}
              onFontSizeChange={setSubtitleFontSize}
              onColorChange={setSubtitleColor}
            />
            <button
              onClick={createProject}
              disabled={Boolean(busy) || !activeInput}
              className="mt-3 inline-flex h-12 w-full items-center justify-center gap-2 rounded-[20px] bg-[#15110d] text-sm font-black text-[#fff7e9] shadow-[0_18px_45px_rgba(21,17,13,.22)] disabled:opacity-50"
            >
              {entryMode === "idea" ? "全平台找素材" : entryMode === "link" ? "解析这个链接" : "上传并开始解读"}
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>

          <WorkflowRail activeStage={activeStage} onSelect={setActiveStage} state={project?.state} />

          <ProjectDock projects={projects} selectedId={selectedId} selectedProject={selectedProject} onSelect={setSelectedId} />
        </aside>

        <section className="flex min-h-[580px] min-w-0 flex-col gap-4 xl:min-h-0">
          <CreationRoute project={project} stage={activeStage} onRunStage={runThroughStage} />
          <div className="min-h-0 flex-1">
            <LiveAnimationPreview
              title={displayTopic}
              projectName={displayProjectName}
              sources={candidates.length}
              scenes={scenes.length}
              chapters={script.chapters.length}
              animationProps={animationProps}
              finalVideoUrl={project && renderStatus.ready ? `/api/projects/${project.manifest.project_id}/video` : ""}
            />
          </div>
        </section>

        <DetailPanel
          stage={activeStage}
          project={project}
          script={script}
          scenes={scenes}
          candidates={candidates}
          transcripts={transcripts}
          insight={insight}
          understanding={understanding}
          onRunStage={runThroughStage}
        />
      </section>
    </main>
  );
}

function CreationRoute({ project, stage, onRunStage }: { project: ProjectDetail | null; stage: StageId; onRunStage: (stage: StageId) => void }) {
  const active = productionSteps.find((item) => item.id === stage) ?? productionSteps[0];
  const ActiveIcon = active.icon;
  const action = stageAction(stage);
  return (
    <section className="relative overflow-hidden rounded-[28px] border border-white/12 bg-[#1d1915] px-5 py-4 text-[#fff6e8] shadow-[0_24px_70px_rgba(0,0,0,.25)]">
      <div className="absolute -right-10 -top-14 h-40 w-40 rounded-full bg-[#ff7448]/18 blur-3xl" />
      <div className="relative flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2 text-xs font-black text-[#f4cba7]">
            <span className="rounded-full border border-white/12 bg-white/8 px-2.5 py-1">制作路线</span>
            <span>{project ? "从灵感走向成片" : "先从一个想法开始"}</span>
          </div>
          <div className="mt-2 flex items-center gap-3">
            <div className="grid h-9 w-9 place-items-center rounded-xl bg-[#f8efe0] text-[#17130f]">
              <ActiveIcon className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-base font-black">{active.title}：{active.caption}</h2>
              <p className="mt-0.5 text-xs font-bold text-white/52">素材、观点、文案和画面会在右侧自然串成一支视频。</p>
            </div>
          </div>
        </div>
        <button
          onClick={() => onRunStage(stage)}
          disabled={!project}
          className="inline-flex h-11 shrink-0 items-center justify-center gap-2 rounded-2xl bg-[#f8efe0] px-4 text-sm font-black text-[#17130f] transition hover:-translate-y-0.5 disabled:cursor-not-allowed disabled:opacity-45"
        >
          <CirclePlay className="h-4 w-4" />
          {action}
        </button>
      </div>
    </section>
  );
}

function OutputSettings({
  voice,
  voiceChoices,
  voiceStyle,
  voiceSpeed,
  sampleText,
  subtitleMaxChars,
  subtitleFontSize,
  subtitleColor,
  onVoiceChange,
  onVoiceStyleChange,
  onVoiceSpeedChange,
  onMaxCharsChange,
  onFontSizeChange,
  onColorChange
}: {
  voice: VoiceChoice;
  voiceChoices: VoiceChoice[];
  voiceStyle: VoiceStyle;
  voiceSpeed: string;
  sampleText: string;
  subtitleMaxChars: number;
  subtitleFontSize: number;
  subtitleColor: string;
  onVoiceChange: (value: string) => void;
  onVoiceStyleChange: (value: VoiceStyle) => void;
  onVoiceSpeedChange: (value: string) => void;
  onMaxCharsChange: (value: number) => void;
  onFontSizeChange: (value: number) => void;
  onColorChange: (value: string) => void;
}) {
  return (
    <div className="mt-3 rounded-[22px] border border-[#d8c8b0] bg-[#fff8ed]/58 p-3">
      <div className="flex items-center gap-2 text-xs font-black text-[#7a6044]">
        <Settings2 className="h-4 w-4" />
        成片设置
      </div>
      <label className="mt-3 block">
        <span className="flex items-center gap-1.5 text-[11px] font-black text-[#7c6d5d]">
          <Volume2 className="h-3.5 w-3.5" />
          配音声音
        </span>
        <select
          value={voice.id}
          onChange={(event) => onVoiceChange(event.target.value)}
          className="mt-1 h-10 w-full rounded-[16px] border border-[#d9c7aa] bg-white px-3 text-sm font-black text-[#15110d] outline-none"
        >
          {voiceChoices.length === 0 ? <option value="">当前设备暂无可用的自然声音</option> : voiceChoices.map((item) => (
            <option key={item.id} value={item.id}>
              {item.label} · {item.note}
            </option>
          ))}
        </select>
      </label>
      <div className="mt-3 grid grid-cols-2 gap-2">
        <label className="block">
          <span className="text-[11px] font-black text-[#7c6d5d]">讲述感觉</span>
          <select
            value={voiceStyle}
            onChange={(event) => onVoiceStyleChange(event.target.value as VoiceStyle)}
            className="mt-1 h-9 w-full rounded-xl border border-[#d9c7aa] bg-white px-2 text-xs font-black text-[#15110d] outline-none"
          >
            {voiceStyleChoices.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
          </select>
        </label>
        <label className="block">
          <span className="text-[11px] font-black text-[#7c6d5d]">语速</span>
          <select
            value={voiceSpeed}
            onChange={(event) => onVoiceSpeedChange(event.target.value)}
            className="mt-1 h-9 w-full rounded-xl border border-[#d9c7aa] bg-white px-2 text-xs font-black text-[#15110d] outline-none"
          >
            <option value="0.92">舒缓</option>
            <option value="1.05">自然（推荐）</option>
            <option value="1.0">标准</option>
            <option value="1.08">稍快</option>
          </select>
        </label>
      </div>
      <VoicePreviewButton voice={voice} style={voiceStyle} speed={voiceSpeed} sampleText={sampleText} />
      <SettingSlider icon={Type} label={`字幕长度 ${subtitleMaxChars} 字`} min={12} max={32} value={subtitleMaxChars} onChange={onMaxCharsChange} />
      <SettingSlider icon={Type} label={`字幕大小 ${subtitleFontSize}`} min={28} max={72} value={subtitleFontSize} onChange={onFontSizeChange} />
      <div className="mt-3">
        <div className="flex items-center gap-1.5 text-[11px] font-black text-[#7c6d5d]">
          <Palette className="h-3.5 w-3.5" />
          字幕颜色
        </div>
        <div className="mt-2 flex gap-2">
          {subtitleColors.map((color) => (
            <button
              key={color}
              onClick={() => onColorChange(color)}
              className={cn("h-8 w-8 rounded-full border-2 shadow-sm", subtitleColor === color ? "border-[#15110d]" : "border-[#d9c7aa]")}
              style={{ background: color }}
              aria-label={`字幕颜色 ${color}`}
            />
          ))}
        </div>
      </div>
      <SubtitleStylePreview maxChars={subtitleMaxChars} fontSize={subtitleFontSize} color={subtitleColor} />
    </div>
  );
}

function VoicePreviewButton({ voice, style, speed, sampleText }: { voice: VoiceChoice; style: VoiceStyle; speed: string; sampleText: string }) {
  const [isPlaying, setIsPlaying] = useState(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const preview = voice;

  useEffect(
    () => () => {
      audioRef.current?.pause();
      audioRef.current = null;
    },
    []
  );

  async function togglePreview() {
    if (audioRef.current && !audioRef.current.paused) {
      audioRef.current.pause();
      setIsPlaying(false);
      return;
    }
    try {
      const response = await fetch("/api/voice/preview", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          provider: voice.provider,
          voice: voice.id,
          style,
          speed,
          pitch: "0Hz",
          volume: "+0%",
          text: sampleText
        })
      });
      if (!response.ok) throw new Error("voice-preview-unavailable");
      const objectUrl = URL.createObjectURL(await response.blob());
      const audio = new Audio(objectUrl);
      audioRef.current = audio;
      audio.onended = () => {
        setIsPlaying(false);
        URL.revokeObjectURL(objectUrl);
      };
      audio.onerror = () => {
        setIsPlaying(false);
        URL.revokeObjectURL(objectUrl);
      };
      audio.onpause = () => setIsPlaying(false);
      setIsPlaying(true);
      await audio.play();
    } catch {
      setIsPlaying(false);
    }
  }

  return (
    <div className="mt-2 flex items-center justify-between gap-3 rounded-[16px] border border-[#d9c7aa] bg-white/62 p-2.5">
      <div className="min-w-0">
        <div className="truncate text-xs font-black text-[#15110d]">{preview.preview}</div>
        <div className="mt-0.5 text-[11px] font-bold text-[#8a7865]">试听会念真实口播片段；成片使用完全相同的声音设置</div>
      </div>
      <button
        type="button"
        onClick={togglePreview}
        className={cn("inline-flex h-9 shrink-0 items-center gap-1.5 rounded-xl px-3 text-xs font-black transition", isPlaying ? "bg-[#2f74ff] text-white" : "bg-[#15110d] text-[#fff7e9]")}
        aria-label={`试听${preview.label}声音`}
      >
        <Volume2 className="h-3.5 w-3.5" />
        {isPlaying ? "停止试听" : "试听声音"}
      </button>
    </div>
  );
}

function SubtitleStylePreview({ maxChars, fontSize, color }: { maxChars: number; fontSize: number; color: string }) {
  const darkCaption = color === "#ffffff";
  const text = "这就是成片里的字幕效果".slice(0, maxChars);
  return (
    <section className="mt-3 overflow-hidden rounded-[18px] border border-[#d5c2a9] bg-[#17130f] p-2.5 shadow-inner">
      <div className="mb-2 flex items-center justify-between px-1 text-[11px] font-black text-[#f5dcc0]">
        <span>字幕画面预览</span>
        <span>{maxChars} 字 / {fontSize} 号</span>
      </div>
      <div className="relative aspect-[16/7] overflow-hidden rounded-[12px] bg-[radial-gradient(circle_at_22%_18%,rgba(47,116,255,.72),transparent_28%),radial-gradient(circle_at_84%_20%,rgba(255,116,72,.52),transparent_24%),linear-gradient(135deg,#1c2b42,#37281d_64%,#10100f)]">
        <div className="absolute left-[10%] top-[18%] h-3 w-[38%] rounded-full bg-white/25" />
        <div className="absolute left-[10%] top-[31%] h-2 w-[24%] rounded-full bg-white/14" />
        <div className="absolute right-[11%] top-[15%] h-11 w-11 rounded-2xl border border-white/20 bg-white/10" />
        <div className="absolute inset-x-3 bottom-3 flex justify-center">
          <span
            className="max-w-full rounded-xl px-3 py-1.5 text-center font-black leading-tight shadow-[0_8px_24px_rgba(0,0,0,.24)]"
            style={{ color, background: darkCaption ? "rgba(17,24,39,.76)" : "rgba(255,250,241,.82)", fontSize: `${Math.max(14, Math.round(fontSize * 0.45))}px` }}
          >
            {text}
          </span>
        </div>
      </div>
    </section>
  );
}

function SettingSlider({ icon: Icon, label, min, max, value, onChange }: { icon: typeof Type; label: string; min: number; max: number; value: number; onChange: (value: number) => void }) {
  return (
    <label className="mt-3 block">
      <span className="flex items-center gap-1.5 text-[11px] font-black text-[#7c6d5d]">
        <Icon className="h-3.5 w-3.5" />
        {label}
      </span>
      <input className="mt-2 w-full accent-[#15110d]" type="range" min={min} max={max} value={value} onChange={(event) => onChange(Number(event.target.value))} />
    </label>
  );
}

function WorkflowRail({ activeStage, onSelect, state }: { activeStage: StageId; onSelect: (stage: StageId) => void; state?: WorkflowState }) {
  return (
    <nav className="shrink-0 rounded-[30px] border border-white/12 bg-[#f1e4d0] p-3 shadow-[0_24px_90px_rgba(0,0,0,.20)]">
      <div className="px-2 pb-2 text-xs font-black text-[#7a6044]">制作路线</div>
      <div className="grid gap-2">
        {productionSteps.map((item, index) => {
          const Icon = item.icon;
          const done = state ? item.steps.every((step) => state[step].status === "success") : false;
          const running = state ? item.steps.some((step) => state[step].status === "running") : false;
          const active = activeStage === item.id;
          return (
            <button
              key={item.id}
              onClick={() => onSelect(item.id)}
              className={cn(
                "flex items-center gap-3 rounded-[22px] border p-3 text-left transition",
                active ? "border-[#15110d] bg-[#15110d] text-[#fff5e8]" : done ? "border-[#9fc9a9] bg-[#e8f4e7]" : running ? "border-[#9fc1ff] bg-[#e9f1ff]" : "border-[#d8c8b0] bg-[#fff8ed]/58 hover:bg-[#fff8ed]"
              )}
            >
              <div className={cn("grid h-10 w-10 shrink-0 place-items-center rounded-2xl", active ? "bg-[#fff5e8] text-[#15110d]" : "bg-[#15110d] text-[#fff5e8]")}>
                <Icon className="h-5 w-5" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <div className="font-black">{item.title}</div>
                  <div className={cn("text-xs font-black", active ? "text-[#fff5e8]/50" : "text-[#8a7865]")}>0{index + 1}</div>
                </div>
                <div className={cn("mt-1 text-xs font-bold", active ? "text-[#fff5e8]/58" : "text-[#7c6d5d]")}>{item.caption}</div>
              </div>
            </button>
          );
        })}
      </div>
    </nav>
  );
}

function LiveAnimationPreview({
  title,
  projectName,
  sources,
  scenes,
  chapters,
  animationProps,
  finalVideoUrl
}: {
  title: string;
  projectName: string;
  sources: number;
  scenes: number;
  chapters: number;
  animationProps: TemplateProps | null;
  finalVideoUrl: string;
}) {
  const durationSeconds = animationProps?.video?.durationSeconds ?? 300;
  return (
    <section className="relative flex h-full min-h-0 flex-col overflow-hidden rounded-[34px] border border-white/12 bg-[#efe4d2] p-5 shadow-[0_30px_120px_rgba(0,0,0,.34)]">
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_30%_10%,rgba(47,116,255,.18),transparent_30%),linear-gradient(180deg,#f9efe0,#e8d7c0)]" />
      <div className="relative z-10 flex items-center justify-between">
        <div className="inline-flex items-center gap-2 rounded-full border border-[#c4d8ff] bg-[#e8f1ff] px-4 py-2 text-sm font-black text-[#214f9b]">
          <Play className="h-4 w-4 fill-[#214f9b]" />
          {finalVideoUrl ? "成片播放" : "16:9 动画预览"}
        </div>
        <div className="rounded-full bg-[#15110d] px-3 py-1.5 text-xs font-black text-[#fff3de]">你的作品画面</div>
      </div>

      <div className="relative z-10 mt-5 min-h-0 flex-1 overflow-hidden rounded-[28px] border border-white/70 bg-[#fffaf1]/86 shadow-[0_30px_80px_rgba(93,66,34,.18)]">
        {finalVideoUrl ? (
          <video
            key={finalVideoUrl}
            src={finalVideoUrl}
            controls
            playsInline
            preload="metadata"
            className="h-full w-full bg-black object-contain"
          />
        ) : animationProps?.scenes?.length ? (
          <Player
            component={TechExplainerLandscapeTemplate}
            durationInFrames={Math.max(90, Math.round(durationSeconds * 30))}
            fps={30}
            compositionWidth={1920}
            compositionHeight={1080}
            inputProps={animationProps}
            acknowledgeRemotionLicense
            controls
            loop
            style={{ width: "100%", height: "100%" }}
          />
        ) : (
          <PreviewPlaceholder title={title} />
        )}
      </div>

      <div className="relative z-10 mt-4 grid grid-cols-4 gap-3">
        <PreviewMetric label="项目" value={projectName} />
        <PreviewMetric label="素材" value={`${sources}`} />
        <PreviewMetric label="脚本" value={`${chapters}`} />
        <PreviewMetric label="分镜" value={`${scenes}`} />
      </div>
    </section>
  );
}

function PreviewPlaceholder({ title }: { title: string }) {
  return (
    <>
      <div className="preview-canvas absolute inset-0" />
      <div className="absolute left-[7%] top-[8%] rounded-full border border-[#cbdfff] bg-[#eaf3ff] px-5 py-2 text-xl font-black text-[#243044] shadow-sm">
        干活的两大支柱
      </div>
      <div className="preview-card absolute left-[9%] top-[28%] w-[34%] rounded-[24px] border-2 border-[#b9d8ff] bg-white/70 p-4 text-center shadow-[0_24px_60px_rgba(47,116,255,.12)]">
        <div className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-white text-[#2f74ff] shadow-[0_12px_30px_rgba(43,76,120,.14)]">
          <Wand2 className="h-6 w-6" />
        </div>
        <div className="mt-3 text-xl font-black text-[#15110d]">执行动作</div>
        <div className="mt-3 grid gap-1.5">
          {["工具调用", "外部交互", "物理操作"].map((item) => (
            <div key={item} className="preview-chip mx-auto rounded-full border border-[#d8e4ff] bg-white px-4 py-1.5 text-sm font-black text-[#2f74ff] shadow-sm">
              {item}
            </div>
          ))}
        </div>
      </div>
      <div className="preview-ghost absolute right-[8%] top-[33%] w-[34%] rounded-[24px] border border-[#e2d3bd] bg-white/38 p-6 blur-[.2px]">
        <div className="h-8 w-44 rounded-full bg-[#eadbc8]" />
        <div className="mt-5 h-5 w-60 rounded-full bg-[#efe3d1]" />
        <div className="mt-3 h-5 w-44 rounded-full bg-[#efe3d1]" />
      </div>
      <div className="absolute inset-x-12 bottom-5 rounded-[18px] bg-[#fffaf1]/72 px-5 py-3 text-center text-[24px] font-black leading-tight tracking-[-0.025em] text-[#111827] shadow-[0_12px_32px_rgba(88,62,32,.10)]">
        {fitDisplayText(title || "讲到哪里，动画就同步到哪里", 18)}
      </div>
    </>
  );
}

function DetailPanel({
  stage,
  project,
  script,
  scenes,
  candidates,
  transcripts,
  insight,
  understanding,
  onRunStage
}: {
  stage: StageId;
  project: ProjectDetail | null;
  script: ReturnType<typeof getScript>;
  scenes: Array<Record<string, unknown>>;
  candidates: Array<Record<string, unknown>>;
  transcripts: Map<string, TranscriptTrace>;
  insight: ReturnType<typeof getInsight>;
  understanding: ReturnType<typeof getUnderstanding>;
  onRunStage: (stage: StageId) => void;
}) {
  const active = productionSteps.find((item) => item.id === stage) ?? productionSteps[0];
  const Icon = active.icon;

  return (
    <aside className="flex min-h-0 flex-col overflow-hidden rounded-[34px] border border-white/12 bg-[#f6ead7] shadow-[0_30px_120px_rgba(0,0,0,.28)]">
      <div className="border-b border-[#ddccb4] p-5">
        <div className="flex items-center justify-between gap-3">
          <div className="inline-flex items-center gap-2 rounded-full border border-[#d8c8b0] bg-[#fff8ed]/70 px-3 py-1.5 text-xs font-black text-[#7a5a37]">
            <Icon className="h-4 w-4" />
            {active.title}
          </div>
          <div className="rounded-full bg-[#15110d] px-3 py-1 text-xs font-black text-[#fff4df]">创作内容</div>
        </div>
        <h2 className="mt-4 text-[30px] font-black leading-tight tracking-[-0.04em] text-[#15110d]">{panelTitle(stage)}</h2>
        <p className="mt-2 text-sm font-bold leading-6 text-[#70665b]">{panelDescription(stage)}</p>
        <button
          onClick={() => onRunStage(stage)}
          disabled={!project}
          className="mt-4 inline-flex h-10 w-full items-center justify-center gap-2 rounded-[16px] bg-[#15110d] px-3 text-sm font-black text-[#fff4df] transition hover:bg-[#2b241d] disabled:cursor-not-allowed disabled:opacity-45"
        >
          <CirclePlay className="h-4 w-4" />
          {stageAction(stage)}
        </button>
      </div>

      <div className="studio-scroll min-h-0 flex-1 overflow-auto p-5">
        {stage === "sources" && (
          <div className="grid gap-3">
            {understanding && <SourceUnderstandingPanel understanding={understanding} />}
            {candidates.map((candidate, index) => (
              <SourceRow key={String(candidate.id)} index={index} candidate={candidate} transcript={transcripts.get(String(candidate.id))} />
            ))}
            {!candidates.length && <EmptyPanel text="生成后，这里会出现真实可追溯素材。" />}
          </div>
        )}

        {stage === "insight" && (
          <div className="grid gap-3">
            <InsightBlock label="视频理解" value={insight.what_happened || "待生成"} />
            <InsightBlock label="主观点" value={insight.main_argument || "待生成"} />
            <InsightBlock label="为什么会火" value={insight.why_it_is_popular || "待生成"} />
            <InsightBlock label="中文化角度" value={insight.domestic_angle || "待生成"} />
            <InsightBlock label="动画表达" value={insight.animation_potential || "待生成"} />
          </div>
        )}

        {stage === "script" && (
          <div className="grid gap-3">
            <ScriptHeader title={script.title} hook={script.hook} />
            {script.chapters.map((chapter, index) => (
              <ChapterRow key={chapter.chapter_id} index={index} title={chapter.title} duration={chapter.duration} voiceover={chapter.voiceover} />
            ))}
            {!script.chapters.length && <EmptyPanel text="脚本章节会出现在这里。" />}
          </div>
        )}

        {stage === "animation" && (
          <div className="grid gap-3">
            {scenes.map((scene) => (
              <SceneMiniCard key={String(scene.scene_id)} scene={scene} />
            ))}
            {!scenes.length && <EmptyPanel text="网页动画分镜会出现在这里。" />}
          </div>
        )}

        {stage === "delivery" && <DeliveryChecklist project={project} />}
      </div>
    </aside>
  );
}

function ProjectDock({ projects, selectedId, selectedProject, onSelect }: { projects: ProjectSummary[]; selectedId: string; selectedProject?: ProjectSummary; onSelect: (id: string) => void }) {
  return (
    <aside className="shrink-0 rounded-[30px] border border-white/12 bg-[#f1e4d0] p-3 shadow-[0_24px_90px_rgba(0,0,0,.20)]">
      <div className="flex items-center justify-between gap-3 px-2 pb-2">
        <div className="text-xs font-black text-[#7a6044]">当前项目</div>
        <div className="rounded-full bg-[#15110d] px-2.5 py-1 text-[11px] font-black text-[#fff4df]">{projects.length} 个</div>
      </div>
      <div className="rounded-[20px] border border-[#15110d] bg-[#15110d] p-3 text-[#fff5e8]">
        <div className="line-clamp-1 text-sm font-black">{toDisplayChinese(selectedProject?.manifest.name ?? "还没有项目")}</div>
        <div className="mt-1 line-clamp-1 text-xs font-bold text-[#fff5e8]/55">{selectedId ? "本地项目已选择" : "创建后显示项目状态"}</div>
      </div>
      {projects.length > 1 && (
        <div className="mt-2 flex gap-2 overflow-x-auto pb-1 studio-scroll">
          {projects.slice(0, 6).map((item) => (
          <button
            key={item.manifest.project_id}
            onClick={() => onSelect(item.manifest.project_id)}
            className={cn(
              "h-8 shrink-0 rounded-full border px-3 text-xs font-black transition",
              selectedId === item.manifest.project_id ? "border-[#15110d] bg-[#15110d] text-[#fff5e8]" : "border-[#d8c8b0] bg-[#fff8ed]/62 text-[#15110d] hover:bg-[#fff8ed]"
            )}
          >
            {fitDisplayText(toDisplayChinese(item.manifest.name), 8)}
          </button>
          ))}
        </div>
      )}
    </aside>
  );
}

function ScriptHeader({ title, hook }: { title: string; hook: string }) {
  return (
    <div className="rounded-[22px] border border-[#dccbb3] bg-[#fff8ed]/66 p-4">
      <div className="text-xs font-black text-[#7c6d5d]">标题</div>
      <div className="mt-2 break-words text-xl font-black leading-tight text-[#15110d]">{cleanPublicText(title || "待生成标题")}</div>
      <div className="mt-4 text-xs font-black text-[#7c6d5d]">开头钩子</div>
      <p className="mt-2 break-words text-sm font-bold leading-6 text-[#55483c]">{cleanPublicText(hook || "待生成钩子。")}</p>
    </div>
  );
}

function ChapterRow({ index, title, duration, voiceover }: { index: number; title: string; duration: number; voiceover: string }) {
  return (
    <article className="rounded-[22px] border border-[#dccbb3] bg-[#fff8ed]/66 p-4">
      <div className="flex items-center justify-between gap-3">
        <div className="text-sm font-black text-[#2f74ff]">0{index + 1}</div>
        <div className="rounded-full bg-[#15110d] px-2.5 py-1 text-xs font-black text-[#fff4df]">{duration}s</div>
      </div>
      <div className="mt-3 break-words text-lg font-black leading-tight text-[#15110d]">{cleanPublicText(title)}</div>
      <p className="mt-2 break-words text-sm font-semibold leading-6 text-[#6b6258]">{cleanPublicText(voiceover)}</p>
    </article>
  );
}

type TranscriptTrace = {
  source_id?: string;
  platform?: string;
  language?: string;
  segments?: Array<{ start?: number; end?: number; text?: string }>;
  important_quotes?: string[];
  unavailable_reason?: string;
  provider?: string;
};

function SourceRow({ index, candidate, transcript }: { index: number; candidate: Record<string, unknown>; transcript?: TranscriptTrace }) {
  const url = String(candidate.url ?? "");
  const hasUrl = url.startsWith("http");
  const views = Number(candidate.views ?? 0);
  const platformLabel = formatPlatform(String(candidate.platform ?? "外网"));

  return (
    <article className="rounded-[22px] border border-[#dccbb3] bg-[#fff8ed]/66 p-4 shadow-sm">
      <div className="flex items-center justify-between gap-3 text-xs font-black text-[#7c6d5d]">
        <span>0{index + 1} · {platformLabel} 参考素材</span>
        <span>{Math.round(Number(candidate.trend_score ?? 0))} 分</span>
      </div>
      <div className="mt-3 text-base font-black leading-6 text-[#15110d]">外网高相关视频素材</div>
      <div className="mt-2 rounded-[16px] border border-[#dfcfb7] bg-white/50 p-3">
        <div className="text-xs font-black text-[#8a7865]">原始标题</div>
        <div className="mt-1 break-words text-sm font-bold leading-5 text-[#443a30]">{String(candidate.title ?? "标题待获取")}</div>
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        <TraceBadge label={String(candidate.channel_or_author ?? "未知作者")} />
        <TraceBadge label={views ? `${formatCompactNumber(views)} 次播放` : "播放量待取"} />
        <TraceBadge label={transcript?.unavailable_reason ? "台词未取到" : `${transcript?.segments?.length ?? 0} 条台词`} hot={!transcript?.unavailable_reason && Boolean(transcript?.segments?.length)} />
      </div>
      <p className="mt-3 line-clamp-2 text-sm font-semibold leading-6 text-[#6b6258]">{String(candidate.why_candidate ?? "")}</p>
      <div className="mt-3 rounded-[16px] border border-[#dfcfb7] bg-white/58 p-3 text-sm font-bold leading-6 text-[#443a30]">
        已提取原始台词片段，用于后续总结和改写。
      </div>
      <div className="mt-3 flex items-center justify-between gap-3">
        <span className="line-clamp-1 min-w-0 text-xs font-bold text-[#8a7865]">{String(candidate.risk_reason ?? "仅作为研究来源")}</span>
        {hasUrl && (
          <a href={url} target="_blank" rel="noreferrer" className="shrink-0 rounded-full bg-[#15110d] px-3 py-1.5 text-xs font-black text-[#fff4df]">
            溯源
          </a>
        )}
      </div>
    </article>
  );
}

function TraceBadge({ label, hot = false }: { label: string; hot?: boolean }) {
  return <span className={cn("rounded-full px-2.5 py-1 text-xs font-black", hot ? "bg-[#e8f1ff] text-[#2454a6]" : "bg-[#f0e0ca] text-[#7a6044]")}>{label}</span>;
}

function SourceUnderstandingPanel({ understanding }: { understanding: NonNullable<ReturnType<typeof getUnderstanding>> }) {
  return (
    <section className="rounded-[24px] border border-[#b9d8ff] bg-[#eaf3ff]/72 p-4 shadow-sm">
      <div className="flex items-center justify-between gap-3">
        <div className="text-xs font-black text-[#2454a6]">从素材里提炼出的内容</div>
        <span className="rounded-full bg-[#15110d] px-2.5 py-1 text-[11px] font-black text-[#fff4df]">内容笔记</span>
      </div>
      <p className="mt-3 break-words text-sm font-bold leading-6 text-[#243044]">{cleanPublicText(understanding.video_summary || "等待素材内容整理。")}</p>
      <TraceSection title="核心判断" items={understanding.core_claims} />
      <TraceSection title="可复用证据" items={understanding.reusable_evidence} />
      <TraceSection title="关键台词" items={understanding.key_quotes} />
    </section>
  );
}

function TraceSection({ title, items = [] }: { title: string; items?: string[] }) {
  const visible = items.filter(Boolean).slice(0, 3);
  if (!visible.length) return null;
  return (
    <div className="mt-4">
      <div className="text-xs font-black text-[#2454a6]">{title}</div>
      <div className="mt-2 grid gap-2">
        {visible.map((item) => (
          <div key={item} className="rounded-[14px] bg-white/66 px-3 py-2 text-xs font-bold leading-5 text-[#334155]">
            {cleanPublicText(item)}
          </div>
        ))}
      </div>
    </div>
  );
}

function SceneMiniCard({ scene }: { scene: Record<string, unknown> }) {
  return (
    <article className="overflow-hidden rounded-[22px] border border-[#dccbb3] bg-[#fff8ed]/66">
      <div className="relative aspect-video bg-[#f8efe0] p-4">
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_20%_20%,rgba(47,116,255,.14),transparent_34%)]" />
        <div className="relative z-10 inline-flex rounded-full bg-[#e8f1ff] px-3 py-1 text-xs font-black text-[#2454a6]">{formatSceneLayout(String(scene.scene_layout))}</div>
        <div className="relative z-10 mt-9 line-clamp-2 max-w-[84%] text-xl font-black leading-tight text-[#15110d]">{String((scene.on_screen_text as string[] | undefined)?.[0] ?? "镜头")}</div>
      </div>
      <div className="p-4 text-xs font-black text-[#7c6d5d]">
        {String(scene.start_time)}s - {String(scene.end_time)}s
      </div>
    </article>
  );
}

function InsightBlock({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-[22px] border border-[#dccbb3] bg-[#fff8ed]/66 p-4">
      <div className="text-xs font-black text-[#7c6d5d]">{label}</div>
      <div className="mt-3 break-words text-base font-bold leading-7 text-[#15110d]">{cleanPublicText(value)}</div>
    </div>
  );
}

function DeliveryChecklist({ project }: { project: ProjectDetail | null }) {
  const voiceStatus = (project?.files["voice/voice-status.json"] ?? {}) as { generated?: boolean; provider?: string; reason?: string };
  const renderStatus = (project?.files["render/render-status.json"] ?? {}) as { ready?: boolean; props_ready?: boolean; audio_ready?: boolean; ffmpeg_ready?: boolean; next_action?: string };
  const narrative = (project?.files["script/narrative-timeline.json"] ?? {}) as { beats?: unknown[]; publication?: { status?: "ready" | "blocked" } };
  const timedNarrative = (project?.files["voice/timed-narrative.json"] ?? {}) as { timedBeats?: unknown[]; captions?: unknown[]; totalDurationSeconds?: number };
  const animation = (project?.files["animation/remotion-props.json"] ?? {}) as { timedVisualBeats?: unknown[] };
  const score = (project?.files["insights/score.json"] ?? {}) as { script_score?: number; animation_score?: number; research_score?: number; render_score?: number; release_ready?: boolean; problems?: string[]; suggestions?: string[] };
  const items = [
    { label: "创作角度", ready: Boolean(project?.files["insights/insight.json"]) },
    { label: `逐句脚本${narrative.beats?.length ? ` · ${narrative.beats.length}段` : ""}`, ready: narrative.publication?.status === "ready" },
    { label: `自然配音${timedNarrative.totalDurationSeconds ? ` · ${Math.round(timedNarrative.totalDurationSeconds)}秒` : ""}`, ready: Boolean(voiceStatus.generated && timedNarrative.timedBeats?.length) },
    { label: `同步字幕${timedNarrative.captions?.length ? ` · ${timedNarrative.captions.length}条` : ""}`, ready: Boolean(timedNarrative.captions?.length) },
    { label: `内容分镜${animation.timedVisualBeats?.length ? ` · ${animation.timedVisualBeats.length}镜` : ""}`, ready: Boolean(animation.timedVisualBeats?.length) },
    { label: "发布验收", ready: Boolean(renderStatus.ready && score.release_ready) }
  ];
  return (
    <div className="grid gap-3">
      <section className="rounded-[22px] border border-[#b9d8ff] bg-[#eaf3ff]/72 p-4 shadow-sm">
        <div className="text-xs font-black text-[#2454a6]">这支视频的同步链路</div>
        <p className="mt-2 text-sm font-bold leading-6 text-[#243044]">
          同一句口播，会同时驱动声音、字幕和画面。只有四项都对齐，才会显示为可发布成片。
        </p>
      </section>
      {items.map((item) => (
        <div key={item.label} className="flex items-center justify-between rounded-[20px] border border-[#dccbb3] bg-[#fff8ed]/66 p-4">
          <span className="font-black text-[#15110d]">{item.label}</span>
          <span className={cn("rounded-full px-3 py-1 text-xs font-black", item.ready ? "bg-[#e7f5e9] text-[#247447]" : "bg-[#f0e0ca] text-[#7a6044]")}>{item.ready ? "已准备" : "待生成"}</span>
        </div>
      ))}
      {(score.script_score || score.problems?.length || score.suggestions?.length) && (
        <div className="rounded-[22px] border border-[#dccbb3] bg-[#fff8ed]/66 p-4">
          <div className="flex items-center justify-between gap-3 text-xs font-black text-[#7c6d5d]">
            <span>发布前检查</span>
            <span className={cn("rounded-full px-2.5 py-1", score.release_ready ? "bg-[#e7f5e9] text-[#247447]" : "bg-[#f0e0ca] text-[#7a6044]")}>{score.release_ready ? "可以发布" : "需要继续打磨"}</span>
          </div>
          <div className="mt-3 grid grid-cols-4 gap-2">
            <QualityScore label="素材" value={score.research_score} />
            <QualityScore label="故事" value={score.script_score} />
            <QualityScore label="画面" value={score.animation_score} />
            <QualityScore label="发布" value={score.render_score} />
          </div>
          {Boolean(score.problems?.length) && <QualityList title="问题" items={score.problems ?? []} />}
          {Boolean(score.suggestions?.length) && <QualityList title="建议" items={score.suggestions ?? []} />}
        </div>
      )}
    </div>
  );
}

function QualityScore({ label, value }: { label: string; value?: number }) {
  return (
    <div className="rounded-[16px] bg-white/58 p-2 text-center">
      <div className="text-[11px] font-black text-[#7c6d5d]">{label}</div>
      <div className="mt-1 text-lg font-black text-[#15110d]">{value ?? "--"}</div>
    </div>
  );
}

function QualityList({ title, items }: { title: string; items: string[] }) {
  return (
    <div className="mt-4">
      <div className="text-xs font-black text-[#7c6d5d]">{title}</div>
      <div className="mt-2 grid gap-2">
        {items.slice(0, 4).map((item) => (
          <div key={item} className="rounded-[14px] bg-white/52 px-3 py-2 text-xs font-bold leading-5 text-[#6b6258]">
            {item}
          </div>
        ))}
      </div>
    </div>
  );
}

function PreviewMetric({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0 rounded-[20px] border border-[#d9c7aa] bg-[#fff8ed]/56 p-3 text-center">
      <div className="text-xs font-black text-[#7c6d5d]">{label}</div>
      <div className="mt-1 truncate text-lg font-black text-[#15110d]">{value}</div>
    </div>
  );
}

function EmptyPanel({ text }: { text: string }) {
  return <div className="rounded-[22px] border border-dashed border-[#cbb99f] bg-[#fff8ed]/46 p-4 text-sm font-bold text-[#806f5d]">{text}</div>;
}

function panelTitle(stage: StageId) {
  return {
    sources: "真实搜到了什么",
    insight: "为什么值得做",
    script: "怎么讲给用户听",
    animation: "每一段怎么动",
    delivery: "最后交付什么"
  }[stage];
}

function panelDescription(stage: StageId) {
  return {
    sources: "每条素材都保留出处、创作者、热度和可用内容，方便挑出真正值得讲的故事。",
    insight: "把海外素材转成中文观众能理解、愿意看的原创判断。",
    script: "短句、口播、章节时长，为后面的动画时间轴服务。",
    animation: "每个镜头都是一个会动的网页动画场景。",
    delivery: "配音、字幕、渲染和质检放在最后，不抢前面的创作流程。"
  }[stage];
}

function getCandidates(project: ProjectDetail) {
  return ((project.files["discovery/candidates.json"] as { candidates?: Array<Record<string, unknown>> } | undefined)?.candidates ?? []);
}

function getTranscriptMap(project: ProjectDetail) {
  const transcripts = ((project.files["research/transcripts.json"] as { transcripts?: TranscriptTrace[] } | undefined)?.transcripts ?? []);
  return new Map(transcripts.map((item) => [String(item.source_id), item]));
}

function getScenes(project: ProjectDetail) {
  return ((project.files["storyboard/storyboard.json"] as { scenes?: Array<Record<string, unknown>> } | undefined)?.scenes ?? []);
}

function getInsight(project: ProjectDetail) {
  return (project.files["insights/insight.json"] ?? {}) as {
    what_happened?: string;
    why_it_is_popular?: string;
    main_argument?: string;
    domestic_angle?: string;
    animation_potential?: string;
  };
}

function getUnderstanding(project: ProjectDetail) {
  const understanding = project.files["research/video-understanding.json"] as
    | {
        mode?: "llm" | "offline";
        video_summary?: string;
        core_claims?: string[];
        reusable_evidence?: string[];
        key_quotes?: string[];
      }
    | undefined;
  if (!understanding) return null;
  return {
    mode: understanding.mode ?? "offline",
    video_summary: understanding.video_summary ?? "",
    core_claims: understanding.core_claims ?? [],
    reusable_evidence: understanding.reusable_evidence ?? [],
    key_quotes: understanding.key_quotes ?? []
  };
}

function getAnimationProps(project: ProjectDetail): TemplateProps | null {
  const props = project.files["animation/remotion-props.json"] as TemplateProps | undefined;
  return props?.scenes?.length ? props : null;
}

function getScript(project: ProjectDetail) {
  const script = (project.files["script/script.json"] ?? {}) as {
    title?: string;
    hook?: string;
    chapters?: Array<{ chapter_id: string; title: string; duration: number; voiceover: string }>;
  };
  return {
    title: script.title ?? "",
    hook: script.hook ?? "",
    chapters: script.chapters ?? []
  };
}

function formatSceneLayout(layout: string) {
  const labels: Record<string, string> = {
    "fullscreen-title": "标题",
    "split-left-visual-right-text": "图文",
    "split-left-text-right-visual": "图文",
    dashboard: "模块",
    flowchart: "流程",
    timeline: "时间线",
    comparison: "对比",
    "code-demo": "代码",
    "product-ui-mock": "界面",
    "data-chart": "图表",
    "quote-card": "观点",
    conclusion: "结论"
  };
  return labels[layout] ?? layout;
}

function formatCompactNumber(value: number) {
  if (value >= 10000) return `${(value / 10000).toFixed(value >= 100000 ? 0 : 1)}万`;
  return String(value);
}

function toDisplayChinese(value: string) {
  const normalized = value.trim();
  const lower = normalized.toLowerCase();
  const known: Record<string, string> = {
    "ai video tools": "智能视频工具",
    "ai-video-tools": "智能视频工具",
    "ai 视频工具": "智能视频工具",
    "ai 工具": "智能工具",
    "ai agent": "智能体",
    "ai agent 工具": "智能体工具"
  };
  if (known[lower]) return known[lower];
  if (/^[a-z0-9\s._:-]+$/i.test(normalized) && lower.includes("video")) return "智能视频工具";
  if (/^[a-z0-9\s._:-]+$/i.test(normalized) && lower.includes("agent")) return "智能体工具";
  return normalized.replace(/\bAI\b/g, "智能").replace(/\bai\b/g, "智能");
}

function cleanPublicText(value: string) {
  return value
    .replace(/AI video tools/gi, "智能视频工具")
    .replace(/AI tools/gi, "智能工具")
    .replace(/AI Agent/gi, "智能体")
    .replace(/\bAI\b/g, "智能")
    .replace(/\bai\b/g, "智能");
}

function fitDisplayText(value: string, max: number) {
  return value.length > max ? `${value.slice(0, max)}…` : value;
}

function inferLinkLabel(value: string) {
  try {
    const url = new URL(value);
    const host = url.hostname.replace(/^www\./, "");
    if (host.includes("youtube") || host.includes("youtu.be")) return "YouTube 视频";
    if (host.includes("douyin")) return "抖音视频";
    if (host.includes("tiktok")) return "TikTok 视频";
    if (host.includes("bilibili") || host.includes("b23.tv")) return "B站视频";
    if (host.includes("instagram")) return "Instagram 内容";
    if (host === "x.com" || host.includes("twitter")) return "X 内容";
    return host;
  } catch {
    return "外部链接";
  }
}

function isHttpUrl(value: string) {
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:";
  } catch {
    return false;
  }
}

async function requestJson<T>(input: RequestInfo | URL, init?: RequestInit): Promise<T> {
  const response = await fetch(input, init);
  const payload = (await response.json().catch(() => ({}))) as { error?: string };
  if (!response.ok) throw new Error(payload.error || `请求失败（${response.status}）`);
  return payload as T;
}

function stageAction(stage: StageId) {
  return {
    sources: "看看相关素材",
    insight: "提炼视频角度",
    script: "写出完整故事",
    animation: "设计动画画面",
    delivery: "准备发布版本"
  }[stage];
}

function formatPlatform(value: string) {
  const lower = value.toLowerCase();
  if (lower.includes("youtube")) return "油管视频";
  if (lower.includes("github")) return "代码社区";
  if (lower.includes("web")) return "网页";
  return value || "外网";
}

function formatSourceProvider(value: string) {
  const lower = value.toLowerCase();
  if (lower.includes("yt-dlp")) return "免费采集";
  if (lower.includes("youtube")) return "官方接口";
  return value || "来源";
}

function cleanQuote(value: string) {
  return value
    .replace(/&nbsp;/g, " ")
    .replace(/&gt;/g, ">")
    .replace(/\s+/g, " ")
    .trim();
}
