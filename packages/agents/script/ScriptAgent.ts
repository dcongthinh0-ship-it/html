import type { ProjectRequest } from "@hot-explainer/shared";

export function generateScript(
  request: ProjectRequest,
  insight: {
    main_argument?: string;
    what_happened?: string;
    audience_pain_point?: string;
    domestic_angle?: string;
    useful_information?: string[];
    animation_potential?: string;
  }
) {
  const topic = displayTopic(request.topic);
  const mainArgument = localizeText(insight.main_argument || `判断 ${topic} 是否值得关注，要看它是否改变真实工作流。`, topic);
  const audienceQuestion = localizeText(insight.audience_pain_point || "中文观众真正关心的是：这件事到底对我有什么用。", topic);
  const domesticAngle = localizeText(insight.domestic_angle || "把海外热度转成国内用户可执行的判断标准。", topic);
  const useful = normalizeKeyPoints(insight.useful_information);
  const title = `${topic} 真正值得关注的，不是热度`;
  const chapters = [
    {
      chapter_id: "ch_01",
      title: "先把热闹降噪",
      duration: 45,
      voiceover: `最近海外关于 ${topic} 的内容很多，但这条视频不追热闹。我们先问一个更硬的问题：${mainArgument}`,
      key_points: ["热度不等于价值", "先提出判断标准", "是否改变工作流"]
    },
    {
      chapter_id: "ch_02",
      title: "素材里真正有用的部分",
      duration: 90,
      voiceover: `我会把原视频里的信息拆成三类：${useful.join("、")}。这些可以复述、可以解释、可以动画化，但原视频画面和原作者表达不能直接搬。`,
      key_points: useful
    },
    {
      chapter_id: "ch_03",
      title: "国内用户怎么判断",
      duration: 105,
      voiceover: `${audienceQuestion} 所以中文化的讲法不是照着翻译，而是换成一个判断框架：${domesticAngle}`,
      key_points: ["用户问题", "中文化角度", "判断框架"]
    },
    {
      chapter_id: "ch_04",
      title: "结论",
      duration: 60,
      voiceover: `结论就是：${mainArgument} 后面的动画会用卡片、流程和对比，把这个判断一步一步讲清楚。`,
      key_points: ["原创观点", "明确判断", "动画表达"]
    }
  ];
  const fullScript = chapters.map((chapter) => chapter.voiceover).join("\n\n");
  return {
    markdown: `# ${title}\n\n${chapters.map((chapter) => `## ${chapter.title}\n${chapter.voiceover}`).join("\n\n")}\n\n## CTA\n如果你想，我下一条可以把这个判断框架做成一张清单。`,
    json: {
      title,
      subtitle: "海外热度背后的中文化判断框架",
      hook: `别急着追 ${topic}，先看它有没有改变真实工作流。`,
      chapters,
      full_script: fullScript,
      cta: "关注我，继续拆真正有用的海外趋势。",
      estimated_duration_seconds: request.duration === "3分钟" ? 180 : request.duration === "8分钟" ? 480 : request.duration === "10分钟" ? 600 : 300
    },
    hooks: {
      hooks: [
        { text: `别急着追 ${topic}，先看它有没有改变真实工作流。`, style: "contrast", score: 91 },
        { text: `${topic} 火了，但真正的问题不是它有多新。`, style: "question", score: 84 },
        { text: `如果一个趋势不能让你少走一步，它可能只是噪音。`, style: "benefit", score: 88 }
      ]
    },
    publishCopy: `标题：${title}\n\n简介：用中文观众能理解的判断框架，拆解 ${topic} 为什么在海外变热，以及它到底值不值得跟进。\n\n标签：#科技解读 #智能工具 #海外趋势 #全动画讲解`
  };
}

function displayTopic(topic: string) {
  const lower = topic.toLowerCase();
  if (lower.includes("video")) return "智能视频工具";
  if (lower.includes("agent")) return "智能体工具";
  if (lower === "ai 工具" || lower === "ai tools") return "智能工具";
  return topic
    .replace(/AI video tools/gi, "智能视频工具")
    .replace(/AI tools/gi, "智能工具")
    .replace(/\bAI\b/g, "智能")
    .replace(/\bai\b/g, "智能");
}

function localizeText(text: string, topic: string) {
  return text
    .replace(/AI video tools/gi, topic)
    .replace(/AI tools/gi, "智能工具")
    .replace(/\bAI\b/g, "智能")
    .replace(/\bai\b/g, "智能");
}

function normalizeKeyPoints(points?: string[]) {
  const fallback = ["原视频观点", "关键台词", "热度信号"];
  if (!points?.length) return fallback;
  const skip = ["免费搜索命中", "继续抽取字幕", "待补充", "暂无", "http", "www."];
  const unique = new Set<string>();
  for (const point of points) {
    const text = point.trim();
    if (!text || skip.some((word) => text.includes(word))) continue;
    if (/^[\x00-\x7F\s.,:;!?'"()&/-]+$/.test(text) || text.length > 28) continue;
    unique.add(localizeText(text, "智能工具").slice(0, 14));
  }
  const normalized = [...unique].slice(0, 3);
  return [...normalized, ...fallback].slice(0, 3);
}
