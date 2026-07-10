import { FileUp } from "lucide-react";

const ACCEPTED_FILES = "video/*,audio/*,image/*,.pdf,.txt,.md,.srt,.vtt,.json,.zip";

function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function FileUploadInput({ file, onFileChange }: { file: File | null; onFileChange: (file: File | null) => void }) {
  return (
    <label className="flex min-h-[110px] cursor-pointer flex-col items-center justify-center rounded-[22px] border border-dashed border-[#bba687] bg-white px-4 py-3 text-center transition hover:border-[#15110d]">
      <input
        type="file"
        className="sr-only"
        accept={ACCEPTED_FILES}
        onChange={(event) => onFileChange(event.target.files?.[0] ?? null)}
      />
      <span className="grid h-10 w-10 place-items-center rounded-2xl bg-[#15110d] text-[#fff7e9]">
        <FileUp className="h-5 w-5" />
      </span>
      <span className="mt-2 max-w-full truncate text-sm font-black text-[#15110d]">{file ? file.name : "选择一个素材文件"}</span>
      <span className="mt-1 text-[11px] font-bold text-[#7c6d5d]">{file ? formatBytes(file.size) : "视频、音频、图片、字幕或文档"}</span>
    </label>
  );
}
