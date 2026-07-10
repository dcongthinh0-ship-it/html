import type { ProjectRequest } from "@hot-explainer/shared";
import type { VideoUnderstanding } from "../understanding/VideoUnderstandingAgent";

export function generateInsight(request: ProjectRequest, understanding?: VideoUnderstanding) {
  return {
    core_topic: request.topic,
    understanding_mode: understanding?.mode ?? "offline",
    what_happened: understanding?.video_summary || `${request.topic} 在海外内容平台形成了新的讨论热度。`,
    why_it_is_popular: understanding?.core_claims?.join("；") || "它同时击中了效率提升、成本下降和认知差三个传播点。",
    audience_pain_point: understanding?.audience_questions?.[0] || "中文观众想知道这到底是不是值得投入时间学习或使用。",
    conflict: "看起来像又一个热点，但背后可能是真正的工作流变化。",
    surprise: "真正值得讲的是素材背后的判断框架，而不是复述原视频。",
    useful_information: understanding?.reusable_evidence?.length ? understanding.reusable_evidence : ["谁在用", "解决什么问题", "局限在哪里", "国内用户如何判断"],
    domestic_angle: understanding?.chinese_angle || "把海外热度翻译成国内用户可执行的选择标准。",
    originality_angle: "基于素材理解做原创判断，不复刻原视频画面和脚本。",
    main_argument: understanding?.core_claims?.[0] || `判断 ${request.topic} 是否值得关注，要看它是否改变了真实工作流，而不是只看播放量。`,
    counter_arguments: ["热度可能来自营销", "部分案例不可复制", "数据可能存在幸存者偏差"],
    examples: understanding?.key_quotes?.slice(0, 3) ?? ["产品团队试用", "程序员工具链", "内容生产流程"],
    animation_potential: understanding?.animation_opportunities?.join("；") || "适合用对比、流程、数据面板和产品 UI mock 做全动画讲解。",
    recommended_structure: ["3 秒钩子", "问题定义", "海外热度证据", "原创判断框架", "国内落地建议", "结论"],
    copyright_notes: understanding?.copyright_notes ?? ["不搬运原视频画面"],
    final_recommendation: "make"
  };
}
