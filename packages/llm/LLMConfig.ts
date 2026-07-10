import { loadLocalLLMSettingsSync } from "./LocalLLMSettings";

export interface LLMConfigStatus {
  provider: "bailian" | "openai-compatible";
  configured: boolean;
  mode: "llm" | "offline";
  model: string;
  baseUrl: string;
  missing: string[];
}

export function getLLMConfigStatus(): LLMConfigStatus {
  loadLocalLLMSettingsSync();
  const provider = (process.env.LLM_PROVIDER || "bailian").toLowerCase() === "openai" ? "openai-compatible" : "bailian";
  const apiKey = process.env.BAILIAN_API_KEY || process.env.OPENAI_API_KEY || "";
  const baseUrl = process.env.BAILIAN_BASE_URL || process.env.OPENAI_BASE_URL || "";
  const model = process.env.BAILIAN_MODEL || process.env.OPENAI_MODEL || "";
  const missing = [
    !apiKey ? "API_KEY" : "",
    !baseUrl ? "BASE_URL" : "",
    !model ? "MODEL" : ""
  ].filter(Boolean);

  return {
    provider,
    configured: missing.length === 0,
    mode: missing.length === 0 ? "llm" : "offline",
    model: model || "未配置",
    baseUrl: baseUrl ? maskBaseUrl(baseUrl) : "未配置",
    missing
  };
}

function maskBaseUrl(value: string) {
  try {
    const url = new URL(value);
    return `${url.origin}${url.pathname === "/" ? "" : url.pathname}`;
  } catch {
    return value.replace(/(api[_-]?key=)[^&]+/i, "$1***");
  }
}
