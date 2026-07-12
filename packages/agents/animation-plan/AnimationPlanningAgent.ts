import type { TimedVisualBeat } from "../storyboard/StoryboardAgent";

export interface TimedCaptionInput {
  id?: string;
  beatId?: string;
  text: string;
  start?: number;
  end?: number;
  startSeconds?: number;
  endSeconds?: number;
}

export interface AnimationStoryboardInput {
  video?: { duration_seconds?: number };
  scenes?: unknown[];
  timedVisualBeats?: TimedVisualBeat[];
  timed_visual_beats?: TimedVisualBeat[];
  captions?: TimedCaptionInput[];
  timedCaptions?: TimedCaptionInput[];
  timed_captions?: TimedCaptionInput[];
}

/**
 * Produces JSON-safe Remotion props. Captions are intentionally passed through
 * untouched: the voice stage owns their timing and the renderer must not
 * redistribute them according to a scene duration.
 */
export function planAnimation(
  storyboard: AnimationStoryboardInput,
  title = "Landscape Explainer",
  subtitleStyle?: { max_chars?: number; font_size?: number; color?: string; background?: string }
) {
  const timedVisualBeats = storyboard.timedVisualBeats ?? storyboard.timed_visual_beats ?? [];
  const captions = storyboard.captions ?? storyboard.timedCaptions ?? storyboard.timed_captions ?? [];
  const timedDuration = timedVisualBeats.at(-1)?.endSeconds ?? 0;
  const captionDuration = captions.reduce((latest, caption) => Math.max(latest, timeOf(caption, "end")), 0);
  const durationSeconds = Math.max(storyboard.video?.duration_seconds ?? 0, timedDuration, captionDuration, 1);

  return {
    generationContract: {
      mode: "structured-props-only",
      timeline: "timedVisualBeats and captions are the canonical timing inputs",
      modelOutputAllowed: ["beat timing", "on-screen Chinese copy", "motion intent", "layout choice", "asset notes"],
      modelOutputBlocked: ["raw TSX", "raw HTML", "runtime JavaScript", "external script tags", "unreviewed CSS"],
      renderer: "Remotion templates in packages/remotion",
      validation: ["JSON serializable", "16:9 safe area", "Chinese public copy", "known visual layout", "one narration beat per visual beat"]
    },
    props: {
      compositionWidth: 1920,
      compositionHeight: 1080,
      fps: 30,
      aspectRatio: "16:9",
      platformPreset: "landscape_explainer",
      theme: {
        name: "editorial_kinetic_explainer",
        fontFamily: "Avenir Next, PingFang SC, system-ui",
        colors: {
          background: "#efe7da",
          primary: "#111827",
          secondary: "#71685d",
          accent: "#2f74ff",
          highlight: "#8b2cff",
          text: "#111827"
        }
      },
      video: {
        title,
        subtitle: "中文原创横版全动画讲解",
        durationSeconds
      },
      subtitleStyle: {
        maxChars: subtitleStyle?.max_chars ?? 22,
        fontSize: subtitleStyle?.font_size ?? 44,
        color: subtitleStyle?.color ?? "#111827",
        background: subtitleStyle?.background ?? "rgba(255,250,241,.72)"
      },
      // Legacy scenes remain solely for old project previews. New render paths
      // select from timedVisualBeats instead.
      scenes: storyboard.scenes ?? [],
      timedVisualBeats,
      captions
    },
    motionCanvasPlan: {
      enabled: false,
      reserved_for: ["kinetic-keyword", "morphing-diagram", "advanced-flowchart", "timeline-burst"],
      notes: "Remotion handles semantic beat entry, information progression, and clean layout changes."
    },
    styleGuide: {
      visual_style: "短视频知识讲解式编辑动画：一个口播节拍对应一个信息主张。来源卡、对比、数据、流程、时间线、清单和结论卡轮换，画面只在语义切换时切换，不做全屏周期闪烁。",
      layout_rules: [
        "16:9 横版安全区，主体内容居中偏上，底部保留醒目的正式字幕",
        "每个视觉节拍只讲一个判断；同一版式连续不超过两次",
        "3–8 秒内必须有信息推进，例如逐条揭示、指标高亮或流程节点点亮",
        "用来源卡、对比、流程、数据和结论等不同版式表达内容，不用空卡片填时长"
      ],
      typography_rules: [
        "开场标题使用超大粗体，3 秒内完成问题抛出",
        "关键词用高亮色和层级表达，避免把整句口播复制到画面",
        "解释文字短句化，每屏最多 2-3 个短语",
        "字幕跟随真实口播时间，不抢主画面"
      ],
      animation_rules: [
        "只在语义节拍开始时入场，禁止固定周期的全屏淡入淡出",
        "对比：左右卡片错峰滑入，差异项在中间聚焦",
        "流程与时间线：节点沿阅读路径依次点亮",
        "数据与清单：逐项揭示并高亮当前结论",
        "结论：核心句短促放大定格；转场快而干净"
      ],
      subtitle_rules: ["渲染 canonical captions，不按场景文案均分", "底部安全区内单行优先", "每条字幕不超过 18-22 个中文字符"],
      safe_area: { top: 80, bottom: 100, left: 100, right: 100 }
    }
  };
}

function timeOf(caption: TimedCaptionInput, boundary: "start" | "end") {
  const seconds = boundary === "start" ? caption.startSeconds ?? caption.start : caption.endSeconds ?? caption.end;
  const value = Number(seconds);
  return Number.isFinite(value) && value > 0 ? value : 0;
}
