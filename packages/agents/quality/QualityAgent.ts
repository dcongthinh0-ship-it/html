export function scoreProject(project?: { files?: Record<string, unknown>; textFiles?: Record<string, string> }) {
  const files = project?.files ?? {};
  const sources = ((files["research/sources.json"] as { sources?: unknown[] } | undefined)?.sources ?? []) as Array<{ url?: string }>;
  const script = (files["script/script.json"] ?? {}) as { title?: string; full_script?: string; chapters?: Array<{ voiceover?: string }> };
  const storyboard = (files["storyboard/storyboard.json"] ?? {}) as { scenes?: Array<{ on_screen_text?: string[]; narrationBeatId?: string }> };
  const subtitles = (files["subtitles/subtitles.json"] ?? {}) as { segments?: Array<{ id?: string; beatId?: string; text?: string; start?: number; end?: number }> };
  const narrative = (files["script/narrative-timeline.json"] ?? {}) as NarrativeTimelineForQuality;
  const timedNarrative = (files["voice/timed-narrative.json"] ?? {}) as TimedNarrativeForQuality;
  const animationProps = (files["animation/remotion-props.json"] ?? {}) as { timedVisualBeats?: Array<{ id?: string; narrationBeatId?: string; startSeconds?: number; endSeconds?: number }> };
  const visualQA = (files["animation/visual-qa.json"] ?? {}) as { passed?: boolean; warnings?: Array<{ code?: string; message?: string } | string> };
  const renderStatus = (files["render/render-status.json"] ?? {}) as RenderStatusForQuality;
  const problems: string[] = [];
  const suggestions: string[] = [];

  if (!sources.length) problems.push("没有可追溯素材来源。");
  if (sources.some((source) => !source.url?.startsWith("http"))) problems.push("部分素材缺少可点击溯源链接。");
  if (!script.full_script) problems.push("口播脚本还没有生成。");
  if (!storyboard.scenes?.length) problems.push("动画分镜还没有生成。");
  if (!subtitles.segments?.length) problems.push("字幕时间轴还没有生成。");
  // Chinese captions must remain semantically intact. A short clause without a
  // safe punctuation boundary may wrap visually, but it must never be sliced
  // through a term merely to meet the preferred 22-character line length.
  if (subtitles.segments?.some((segment) => (segment.text ?? "").length > 40)) problems.push("部分字幕超过 40 个字符，超过安全可读范围。");
  if (subtitles.segments?.some((segment) => !hasValidRange(segment))) problems.push("字幕缺少有效的真实时间范围。");
  if (hasOverlappingCaptions(subtitles.segments ?? [])) problems.push("字幕时间轴存在重叠。");
  if (!renderStatus.ready) {
    if (!renderStatus.props_ready) problems.push("缺少 Remotion 动画 props。");
    if (!renderStatus.audio_ready) problems.push("缺少本地配音文件。");
    if (!renderStatus.ffmpeg_ready) problems.push("未检测到 ffmpeg，暂不能自动合成最终视频。");
  }
  if (hasPublicEnglishLeak([script.title, script.full_script, ...(storyboard.scenes?.flatMap((scene) => scene.on_screen_text ?? []) ?? [])])) {
    problems.push("成片公开文案里仍可能有英文主题泄露。");
  }

  validateNarrativeQuality({ narrative, timedNarrative, subtitles, animationProps, visualQA, renderStatus, script, problems });

  if (!suggestions.length) {
    suggestions.push("保留来源卡片，确保每个核心判断都能点回原始素材。");
    suggestions.push("导出前再检查底部字幕是否遮挡主画面。");
  }

  const researchScore = Math.min(100, sources.length * 24 + (sources.every((source) => source.url?.startsWith("http")) ? 20 : 0));
  const releaseReady = problems.length === 0;
  const scriptScore = narrative.publication?.status === "ready" ? 92 : script.full_script ? 55 : 30;
  const animationScore = animationProps.timedVisualBeats?.length && visualQA.passed ? 90 : storyboard.scenes?.length ? 45 : 25;
  const renderScore = releaseReady && renderStatus.ready ? 96 : renderStatus.props_ready && renderStatus.audio_ready ? 55 : 35;

  return {
    script_score: scriptScore,
    animation_score: animationScore,
    research_score: researchScore,
    render_score: renderScore,
    originality_score: script.full_script ? 84 : 40,
    risk_score: Math.min(90, problems.length * 16),
    release_ready: releaseReady,
    problems,
    suggestions
  };
}

interface NarrativeTimelineForQuality {
  mode?: "llm" | "offline";
  publication?: { status?: "ready" | "blocked"; reasons?: string[] };
  targetDurationSeconds?: number;
  estimatedDurationSeconds?: number;
  beats?: Array<{ id?: string; narration?: string; sourceIds?: string[]; evidence?: unknown[] }>;
}

interface TimedNarrativeForQuality {
  totalDurationSeconds?: number;
  timedBeats?: Array<{ id?: string; startSeconds?: number; endSeconds?: number; start?: number; end?: number }>;
}

interface RenderStatusForQuality {
  ready?: boolean;
  props_ready?: boolean;
  audio_ready?: boolean;
  ffmpeg_ready?: boolean;
  durationSeconds?: number;
  duration_seconds?: number;
  expectedDurationSeconds?: number;
  expected_duration_seconds?: number;
}

function validateNarrativeQuality(input: {
  narrative: NarrativeTimelineForQuality;
  timedNarrative: TimedNarrativeForQuality;
  subtitles: { segments?: Array<{ id?: string; beatId?: string; text?: string; start?: number; end?: number }> };
  animationProps: { timedVisualBeats?: Array<{ id?: string; narrationBeatId?: string; startSeconds?: number; endSeconds?: number }> };
  visualQA: { passed?: boolean; warnings?: Array<{ code?: string; message?: string } | string> };
  renderStatus: RenderStatusForQuality;
  script: { full_script?: string };
  problems: string[];
}) {
  const { narrative, timedNarrative, subtitles, animationProps, visualQA, renderStatus, script, problems } = input;
  const beats = narrative.beats ?? [];
  if (!beats.length) {
    problems.push("缺少统一叙事时间轴，不能确认声音、字幕和画面是否来自同一句内容。");
    return;
  }
  if (narrative.mode !== "llm" || narrative.publication?.status !== "ready") {
    problems.push("叙事时间轴没有通过可发布的内容审校。");
  }

  const target = Number(narrative.targetDurationSeconds);
  const minimumBeats = Number.isFinite(target) && target >= 180 ? Math.ceil(target / 8) : 3;
  if (beats.length < minimumBeats) problems.push(`内容节拍不足：目标时长需要至少 ${minimumBeats} 个逐句视觉节拍。`);
  if (beats.some((beat) => !beat.id || !beat.narration?.trim() || !beat.sourceIds?.length || !beat.evidence?.length)) {
    problems.push("部分口播句缺少素材依据或视觉表达，不能进入发布环节。");
  }

  const requiredCharacters = Number.isFinite(target) ? Math.max(160, Math.floor(target * 3.5)) : 160;
  if ((script.full_script?.replace(/\s/g, "").length ?? 0) < requiredCharacters) {
    problems.push("口播内容不足以支撑目标时长，不能用静态画面补时长。");
  }

  const totalDuration = Number(timedNarrative.totalDurationSeconds);
  if (!Number.isFinite(totalDuration) || totalDuration <= 0) {
    problems.push("缺少按真实音频测量的逐句时间轴。");
  } else if (Number.isFinite(target) && Math.abs(totalDuration - target) > target * 0.05) {
    problems.push("真实配音时长偏离目标时长超过 5%，需要先改写脚本或重新配音。");
  }

  if (renderStatus.ready) {
    const renderedDuration = Number(renderStatus.durationSeconds ?? renderStatus.duration_seconds);
    if (!Number.isFinite(renderedDuration) || renderedDuration <= 0) {
      problems.push("最终视频没有记录可核验的时长，不能确认它是否使用了当前配音。");
    } else if (Number.isFinite(totalDuration) && Math.abs(renderedDuration - totalDuration) > 1.5) {
      problems.push("最终视频时长与当前真实配音不一致，旧成片不能作为本次交付。");
    }
  }

  const timedIds = new Set((timedNarrative.timedBeats ?? []).map((beat) => beat.id).filter(Boolean));
  const captionIds = new Set((subtitles.segments ?? []).map((caption) => caption.beatId ?? caption.id).filter(Boolean));
  const visualIds = new Set((animationProps.timedVisualBeats ?? []).map((beat) => beat.narrationBeatId ?? beat.id).filter(Boolean));
  for (const beat of beats) {
    if (!timedIds.has(beat.id)) problems.push(`口播句 ${beat.id} 缺少真实音频时间。`);
    if (!captionIds.has(beat.id)) problems.push(`口播句 ${beat.id} 缺少正式字幕。`);
    if (!visualIds.has(beat.id)) problems.push(`口播句 ${beat.id} 缺少对应画面。`);
  }

  if (visualQA.passed !== true) problems.push("逐句视觉质检未通过。");
  if ((visualQA.warnings ?? []).some((warning) => typeof warning === "string" ? /duplicate|重复/u.test(warning) : /duplicate|重复/u.test(`${warning.code ?? ""}${warning.message ?? ""}`))) {
    problems.push("画面存在重复镜头警告，必须先重做对应视觉节拍。");
  }
}

function hasValidRange(segment: { start?: number; end?: number }) {
  return Number.isFinite(segment.start) && Number.isFinite(segment.end) && Number(segment.start) >= 0 && Number(segment.end) > Number(segment.start);
}

function hasOverlappingCaptions(segments: Array<{ start?: number; end?: number }>) {
  const ordered = segments.filter(hasValidRange).sort((left, right) => Number(left.start) - Number(right.start));
  return ordered.some((segment, index) => index > 0 && Number(segment.start) < Number(ordered[index - 1]?.end));
}

function hasPublicEnglishLeak(values: Array<string | undefined>) {
  return values.filter(Boolean).some((value) => /\bAI video tools\b|\bAI tools\b/i.test(value ?? ""));
}
