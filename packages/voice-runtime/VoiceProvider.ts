export interface VoiceDescriptor {
  id: string;
  providerId: string;
  label: string;
  locale: string;
  gender?: "female" | "male" | "neutral";
  description?: string;
}

export interface VoiceSynthesisRequest {
  text: string;
  voiceId: string;
  outputPath: string;
  speed?: number;
}

export interface VoiceSynthesisResult {
  providerId: string;
  voiceId: string;
  outputPath: string;
  format: "wav" | "aiff" | "mp3";
}

export interface VoiceProvider {
  readonly id: string;
  isAvailable(): Promise<boolean>;
  listVoices(): Promise<VoiceDescriptor[]>;
  synthesize(request: VoiceSynthesisRequest): Promise<VoiceSynthesisResult>;
}
