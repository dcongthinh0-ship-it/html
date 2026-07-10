export class FFmpegCommandBuilder {
  finalMp4(inputVideo: string, inputAudio: string, output: string) {
    return `ffmpeg -y -i ${inputVideo} -i ${inputAudio} -c:v libx264 -pix_fmt yuv420p -c:a aac -shortest ${output}`;
  }
}
