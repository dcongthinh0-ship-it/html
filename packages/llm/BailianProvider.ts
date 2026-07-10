import { OpenAICompatibleProvider } from "./OpenAICompatibleProvider";
import { loadLocalLLMSettingsSync } from "./LocalLLMSettings";

export class BailianProvider extends OpenAICompatibleProvider {
  readonly name = "bailian";

  constructor() {
    loadLocalLLMSettingsSync();
    super({
      apiKey: process.env.BAILIAN_API_KEY || process.env.OPENAI_API_KEY,
      baseUrl: process.env.BAILIAN_BASE_URL || process.env.OPENAI_BASE_URL,
      model: process.env.BAILIAN_MODEL || process.env.OPENAI_MODEL
    });
  }
}
