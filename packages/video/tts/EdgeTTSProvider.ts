export interface TTSRequest {
  text: string;
  voice: string;
  speed: string;
  pitch: string;
  outputPath: string;
}

export class EdgeTTSProvider {
  buildCommand(request: TTSRequest) {
    return `edge-tts --voice ${request.voice} --rate ${request.speed} --text "${request.text.replace(/"/g, '\\"')}" --write-media ${request.outputPath}`;
  }
}
