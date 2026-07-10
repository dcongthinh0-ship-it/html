import { NextResponse } from "next/server";
import { getLLMConfigStatus, LLMRouter } from "@hot-explainer/llm";

export async function POST() {
  const status = getLLMConfigStatus();
  if (!status.configured) {
    return NextResponse.json({
      ok: false,
      llm: status,
      message: "模型未配置，当前会使用本地离线模板模式。"
    });
  }

  try {
    const response = await new LLMRouter().generate(
      [
        { role: "system", content: "只回答 JSON。" },
        { role: "user", content: "返回 {\"ok\":true,\"message\":\"模型连接正常\"}" }
      ],
      { agentName: "LLMConnectionTest", responseFormat: "json", temperature: 0 }
    );
    return NextResponse.json({ ok: true, llm: status, response: response.content });
  } catch (error) {
    return NextResponse.json(
      {
        ok: false,
        llm: status,
        message: error instanceof Error ? error.message : String(error)
      },
      { status: 502 }
    );
  }
}
