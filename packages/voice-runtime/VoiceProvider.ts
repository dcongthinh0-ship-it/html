export interface VoiceDescriptor {
  id: string;
  providerId: string;
  label: string;
  locale: string;
  gender?: "female" | "male" | "neutral";
  description?: string;
}

export type VoiceProviderId = "edge-tts" | "macos-say";
export type VoiceDeliveryStyle = "neutral" | "professional" | "warm" | "energetic" | "calm";

/**
 * The same configuration is used for an audition and final synthesis. It is
 * persisted with a project so a final render cannot silently change voice.
 */
export interface VoiceConfiguration {
  provider: VoiceProviderId;
  voiceId: string;
  speed: number;
  style?: VoiceDeliveryStyle;
  pitch?: string;
  volume?: string;
  /** macOS say is intentionally limited to explicit local-development use. */
  developmentFallback?: boolean;
}

export interface VoiceSynthesisRequest {
  text: string;
  voiceId: string;
  outputPath: string;
  speed?: number;
  style?: VoiceDeliveryStyle;
  pitch?: string;
  volume?: string;
}

export interface VoiceSynthesisResult {
  providerId: string;
  voiceId: string;
  outputPath: string;
  format: "wav" | "aiff" | "mp3";
}

export interface VoiceProvider {
  readonly id: string;
  /** Providers such as macOS say are useful locally but must never become a release default. */
  readonly developmentFallbackOnly?: boolean;
  isAvailable(): Promise<boolean>;
  listVoices(): Promise<VoiceDescriptor[]>;
  synthesize(request: VoiceSynthesisRequest): Promise<VoiceSynthesisResult>;
}
