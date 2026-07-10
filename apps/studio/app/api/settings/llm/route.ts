import { NextResponse } from "next/server";
import { getLLMConfigStatus, saveLocalLLMSettings } from "@hot-explainer/llm";
import { z } from "zod";

const saveSchema = z.object({
  provider: z.string().optional(),
  apiKey: z.string().optional(),
  baseUrl: z.string().optional(),
  model: z.string().optional()
});

export async function GET() {
  return NextResponse.json({ llm: getLLMConfigStatus() });
}

export async function POST(request: Request) {
  const body = saveSchema.parse(await request.json());
  await saveLocalLLMSettings(body);
  return NextResponse.json({ llm: getLLMConfigStatus(), message: "模型配置已保存到本地 .env.local。" });
}
