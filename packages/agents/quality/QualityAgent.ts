export function scoreProject(project?: { files?: Record<string, unknown>; textFiles?: Record<string, string> }) {
  const files = project?.files ?? {};
  const sources = ((files["research/sources.json"] as { sources?: unknown[] } | undefined)?.sources ?? []) as Array<{ url?: string }>;
  const script = (files["script/script.json"] ?? {}) as { title?: string; full_script?: string; chapters?: Array<{ voiceover?: string }> };
  const storyboard = (files["storyboard/storyboard.json"] ?? {}) as { scenes?: Array<{ on_screen_text?: string[] }> };
  const subtitles = (files["subtitles/subtitles.json"] ?? {}) as { segments?: Array<{ text?: string }> };
  const renderStatus = (files["render/render-status.json"] ?? {}) as { ready?: boolean; props_ready?: boolean; audio_ready?: boolean; ffmpeg_ready?: boolean };
  const problems: string[] = [];
  const suggestions: string[] = [];

  if (!sources.length) problems.push("没有可追溯素材来源。");
  if (sources.some((source) => !source.url?.startsWith("http"))) problems.push("部分素材缺少可点击溯源链接。");
  if (!script.full_script) problems.push("口播脚本还没有生成。");
  if (!storyboard.scenes?.length) problems.push("动画分镜还没有生成。");
  if (!subtitles.segments?.length) problems.push("字幕时间轴还没有生成。");
  if (subtitles.segments?.some((segment) => (segment.text ?? "").length > 28)) suggestions.push("部分字幕偏长，建议继续压短到 18-22 个中文字符。");
  if (!renderStatus.ready) {
    if (!renderStatus.props_ready) problems.push("缺少 Remotion 动画 props。");
    if (!renderStatus.audio_ready) problems.push("缺少本地配音文件。");
    if (!renderStatus.ffmpeg_ready) problems.push("未检测到 ffmpeg，暂不能自动合成最终视频。");
  }
  if (hasPublicEnglishLeak([script.title, script.full_script, ...(storyboard.scenes?.flatMap((scene) => scene.on_screen_text ?? []) ?? [])])) {
    problems.push("成片公开文案里仍可能有英文主题泄露。");
  }

  if (!suggestions.length) {
    suggestions.push("保留来源卡片，确保每个核心判断都能点回原始素材。");
    suggestions.push("导出前再检查底部字幕是否遮挡主画面。");
  }

  const researchScore = Math.min(100, sources.length * 24 + (sources.every((source) => source.url?.startsWith("http")) ? 20 : 0));
  const scriptScore = script.full_script ? 84 : 30;
  const animationScore = storyboard.scenes?.length ? 82 + Math.min(10, storyboard.scenes.length * 2) : 25;
  const renderScore = renderStatus.ready ? 92 : renderStatus.props_ready && renderStatus.audio_ready ? 70 : 35;

  return {
    script_score: scriptScore,
    animation_score: animationScore,
    research_score: researchScore,
    render_score: renderScore,
    originality_score: script.full_script ? 84 : 40,
    risk_score: Math.min(90, problems.length * 16),
    problems,
    suggestions
  };
}

function hasPublicEnglishLeak(values: Array<string | undefined>) {
  return values.filter(Boolean).some((value) => /\bAI video tools\b|\bAI tools\b/i.test(value ?? ""));
}
