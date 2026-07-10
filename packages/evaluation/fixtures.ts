import type { EvaluationInput } from "./EvaluationSuite";

export const evaluationFixtures: EvaluationInput[] = [
  {
    fixtureId: "agent-tools-landscape-v1",
    versions: { agent: "baseline", skill: "baseline", model: "offline" },
    claims: [
      { text: "智能体可以调用工具", evidenceIds: ["evidence-1"] },
      { text: "工作流应有失败恢复", evidenceIds: ["evidence-2"] }
    ],
    sourceText: "Agent systems use tools and orchestrated workflows.",
    scriptText: "智能体不是只会聊天。它会根据目标选择工具，并在失败后恢复任务。",
    shots: [{ sceneId: "title" }, { sceneId: "process" }, { sceneId: "comparison" }, { sceneId: "callout" }],
    subtitles: [
      { start: 0, end: 2.5, text: "智能体不是只会聊天" },
      { start: 2.5, end: 6, text: "它会选择工具并恢复任务" }
    ],
    audioDuration: 6,
    render: { propsReady: true, audioReady: true, outputBytes: 1024, expectedDuration: 6, actualDuration: 6 }
  }
];
