import type { CandidateSource, ProjectRequest } from "@hot-explainer/shared";
import { YouTubeTranscriptProvider, YtDlpTranscriptProvider } from "@hot-explainer/sources";

export async function researchSources(request: ProjectRequest, candidates: CandidateSource[]) {
  const selected = candidates.slice(0, 3);
  const transcriptProvider = new YouTubeTranscriptProvider();
  const universalTranscriptProvider = new YtDlpTranscriptProvider();
  const transcripts = await Promise.all(
    selected.map(async (candidate) => {
      if (candidate.platform === "youtube") {
        const transcript = await transcriptProvider.fetch(candidate);
        if (!transcript.unavailable_reason) return transcript;
        return universalTranscriptProvider.fetch(candidate);
      }
      return universalTranscriptProvider.fetch(candidate);
    })
  );

  return {
    sources: selected.map((candidate, index) => ({
      id: `source_${String(index + 1).padStart(3, "0")}`,
      type: candidate.platform.toLowerCase().includes("github") ? "github" : "article",
      title: candidate.title,
      url: candidate.url,
      author: candidate.channel_or_author,
      published_at: candidate.published_at,
      summary: `${candidate.title} 的信息可以支持一条 ${request.duration} ${request.style} 视频。`,
      key_points: ["爆点来自新旧方案对比", "国内化角度需要强调可落地性", "全动画可以避免版权依赖"],
      evidence: [candidate.description, candidate.why_candidate],
      relevance: candidate.trend_score
    })),
    transcripts,
    comments: selected.map((candidate) => ({
      source_id: candidate.id,
      text: "Users care about whether this is actually useful in daily work.",
      likes: 128,
      sentiment: "positive",
      insight: "评论区关注点可转化为中文观众的核心疑问。"
    })),
    notes: buildNotes(request, selected, transcripts),
    summary: {
      topic: request.topic,
      selected_sources: selected.map((candidate) => candidate.id),
      useful_information: ["趋势信号", "观众痛点", "动画表达切入点"],
      needs_verification: ["关键数据需要接入真实搜索 provider 后复核"]
    }
  };
}

function buildNotes(request: ProjectRequest, candidates: CandidateSource[], transcripts: Array<{ summary: string; unavailable_reason?: string }>) {
  const transcriptCount = transcripts.filter((item) => !item.unavailable_reason).length;
  return `# Research Notes

## 这个内容到底讲了什么
围绕「${request.topic}」共选取 ${candidates.length} 个候选来源，其中 ${transcriptCount} 个已拿到可读字幕或台词片段。

## 有价值的信息
- 先从标题、简介、热度、频道和评论线索判断选题价值。
- 对有字幕的视频，提取完整台词、核心句子和可复述观点。
- 对无字幕的视频，后续需要接入本地 ASR 才能做到真正“看完整条视频”。

## 中文化讲解角度
- 不搬运原视频，不复刻原画面。
- 把海外内容转成中文观众关心的问题、判断标准和落地场景。

## 适合动画的点
- 用流程图解释问题链路。
- 用对比表拆解观点冲突。
- 用产品 UI mock 或数据卡表达证据和结论。`;
}
