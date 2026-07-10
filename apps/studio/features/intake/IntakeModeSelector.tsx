import { FileUp, Link2, Search, type LucideIcon } from "lucide-react";
import { cn } from "../../lib/cn";
import type { EntryMode } from "./types";

const modes: Array<{ id: EntryMode; title: string; caption: string; icon: LucideIcon }> = [
  { id: "idea", title: "输入想法", caption: "全平台找素材", icon: Search },
  { id: "link", title: "粘贴链接", caption: "先解析单条", icon: Link2 },
  { id: "file", title: "上传文件", caption: "视频、音频或文档", icon: FileUp }
];

export function IntakeModeSelector({ mode, onChange }: { mode: EntryMode; onChange: (mode: EntryMode) => void }) {
  return (
    <div className="mt-4 grid grid-cols-3 gap-2">
      {modes.map((item) => {
        const Icon = item.icon;
        const active = mode === item.id;
        return (
          <button
            key={item.id}
            type="button"
            onClick={() => onChange(item.id)}
            aria-pressed={active}
            className={cn(
              "min-w-0 rounded-[20px] border p-2.5 text-left transition",
              active
                ? "border-[#15110d] bg-[#15110d] text-[#fff7e9] shadow-[0_18px_42px_rgba(21,17,13,.18)]"
                : "border-[#d7c4aa] bg-[#fff8ed]/64 text-[#15110d] hover:bg-[#fff8ed]"
            )}
          >
            <div className={cn("grid h-8 w-8 place-items-center rounded-xl", active ? "bg-[#fff7e9] text-[#15110d]" : "bg-[#15110d] text-[#fff7e9]")}>
              <Icon className="h-4 w-4" />
            </div>
            <div className="mt-2 truncate text-xs font-black">{item.title}</div>
            <div className={cn("mt-1 truncate text-[10px] font-bold", active ? "text-[#fff7e9]/58" : "text-[#7c6d5d]")}>{item.caption}</div>
          </button>
        );
      })}
    </div>
  );
}
