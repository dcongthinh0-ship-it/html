import type { VoiceDescriptor, VoiceProvider, VoiceSynthesisRequest, VoiceSynthesisResult } from "./VoiceProvider";

export interface VoiceSynthesisPolicy {
  /** Required to synthesize with a provider marked developmentFallbackOnly. */
  allowDevelopmentFallback?: boolean;
}

export class VoiceRegistry {
  private readonly providers = new Map<string, VoiceProvider>();

  constructor(providers: readonly VoiceProvider[] = []) {
    for (const provider of providers) this.register(provider);
  }

  register(provider: VoiceProvider) {
    if (!provider.id.trim()) throw new Error("Voice provider id cannot be empty");
    if (this.providers.has(provider.id)) throw new Error(`Voice provider already registered: ${provider.id}`);
    this.providers.set(provider.id, provider);
  }

  async capabilities(): Promise<Array<{ providerId: string; available: boolean; voices: VoiceDescriptor[] }>> {
    return Promise.all([...this.providers.values()].map(async (provider) => {
      const available = await provider.isAvailable();
      return { providerId: provider.id, available, voices: available ? await provider.listVoices() : [] };
    }));
  }

  async listAvailableVoices() {
    return (await this.capabilities()).flatMap((item) => item.voices);
  }

  async synthesize(providerId: string, request: VoiceSynthesisRequest, policy: VoiceSynthesisPolicy = {}): Promise<VoiceSynthesisResult> {
    const provider = this.providers.get(providerId);
    if (!provider || !(await provider.isAvailable())) throw new Error(`Voice provider is unavailable: ${providerId}`);
    if (provider.developmentFallbackOnly && !policy.allowDevelopmentFallback) {
      throw new Error(`Voice provider requires an explicit development fallback: ${providerId}`);
    }
    const voices = await provider.listVoices();
    if (!voices.some((voice) => voice.id === request.voiceId)) throw new Error(`Voice is unavailable: ${providerId}/${request.voiceId}`);
    return provider.synthesize(request);
  }
}
