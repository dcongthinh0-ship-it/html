export function planAnimation(
  storyboard: { video?: { duration_seconds?: number }; scenes?: unknown[] },
  title = "Landscape Explainer",
  subtitleStyle?: { max_chars?: number; font_size?: number; color?: string; background?: string }
) {
  return {
    generationContract: {
      mode: "structured-props-only",
      modelOutputAllowed: ["scene timing", "on-screen Chinese copy", "motion intent", "layout choice", "asset notes"],
      modelOutputBlocked: ["raw TSX", "raw HTML", "runtime JavaScript", "external script tags", "unreviewed CSS"],
      renderer: "Remotion templates in packages/remotion",
      validation: ["JSON serializable", "16:9 safe area", "Chinese public copy", "known scene component names"]
    },
    props: {
      compositionWidth: 1920,
      compositionHeight: 1080,
      fps: 30,
      aspectRatio: "16:9",
      platformPreset: "landscape_explainer",
      theme: {
        name: "kinetic_shortform_explainer",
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
        durationSeconds: storyboard.video?.duration_seconds ?? 300
      },
      subtitleStyle: {
        maxChars: subtitleStyle?.max_chars ?? 22,
        fontSize: subtitleStyle?.font_size ?? 44,
        color: subtitleStyle?.color ?? "#111827",
        background: subtitleStyle?.background ?? "rgba(255,250,241,.72)"
      },
      scenes: storyboard.scenes ?? []
    },
    motionCanvasPlan: {
      enabled: false,
      reserved_for: ["kinetic-keyword", "morphing-diagram", "advanced-flowchart", "timeline-burst"],
      notes: "Motion Canvas reserved for high-complexity short-form explainer animation."
    },
    styleGuide: {
      visual_style: "短视频知识讲解式全动画：米白/奶油色背景，中心浮层卡片，分层模块逐个高亮，非当前层虚化淡出，关键词用蓝紫橙点亮，底部保留大号深色口播字幕。适用于任意题材，不绑定面试内容。",
      layout_rules: [
        "16:9 横版安全区，主体内容居中偏上，底部保留醒目的大号口播字幕",
        "每个镜头只讲一个判断，避免大段文字堆屏",
        "画面结构优先使用顶部小胶囊标签 + 中心大卡片 + 分层解释模块",
        "可在中心分层卡片、左右解释卡、流程路径、对比矩阵之间切换节奏"
      ],
      typography_rules: [
        "开场标题使用超大粗体，3 秒内完成问题抛出",
        "关键词用高亮色、描边或放大弹出，形成记忆点",
        "解释文字短句化，每屏最多 2-3 个短语",
        "字幕跟随口播，不抢主画面"
      ],
      animation_rules: [
        "开场：标题快速入场 + 轻微缩放 + 关键词撞入",
        "解释：当前模块放大并保持清晰，上一层降低透明度，下一层虚化等待揭示",
        "对比：左右两侧卡片滑入，中间用箭头或分割线强调差异",
        "流程：节点沿路径依次点亮，线条跟随绘制",
        "结论：核心句放大定格，配合短促音效和背景压暗",
        "转场快而干净，不做花哨长转场"
      ],
      subtitle_rules: ["底部安全区内单行优先", "每条字幕不超过 18-22 个中文字符", "重点词在主画面动画里表达，不靠字幕堆信息"],
      safe_area: { top: 80, bottom: 100, left: 100, right: 100 }
    }
  };
}
