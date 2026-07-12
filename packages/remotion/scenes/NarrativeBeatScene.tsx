import React from "react";
import { interpolate, spring, useVideoConfig } from "remotion";
import { firstClause, type TimedVisualBeat } from "../contracts";

const ACCENTS = ["#2f74ff", "#8b2cff", "#e6651c", "#139c72", "#d84c7b"];

export const NarrativeBeatScene = ({ beat, elapsedSeconds, durationSeconds }: { beat: TimedVisualBeat; elapsedSeconds: number; durationSeconds: number }) => {
  const { fps } = useVideoConfig();
  const frame = Math.max(0, Math.round(elapsedSeconds * fps));
  const progress = Math.min(1, Math.max(0, elapsedSeconds / Math.max(durationSeconds, 0.1)));
  const enter = spring({ frame, fps, config: { damping: 18, stiffness: 126, mass: 0.72 } });
  const opacity = interpolate(enter, [0, 1], [0, 1]);
  const translate = motionOffset(beat.motion, enter);
  const payload = contentFor(beat);

  return (
    <div style={{ position: "absolute", inset: "68px 96px 154px", color: "#111827", opacity, transform: `translate3d(${translate.x}px, ${translate.y}px, 0) scale(${translate.scale})` }}>
      <Ambient accent={ACCENTS[beat.order % ACCENTS.length]!} progress={progress} />
      <BeatHeader beat={beat} title={payload.title} frame={frame} />
      {beat.layout === "title" && <TitleLayout title={payload.title} items={payload.items} description={beat.visualIntent.description} frame={frame} fps={fps} />}
      {beat.layout === "source-card" && <SourceCardLayout title={payload.title} items={payload.items} narration={beat.narration} frame={frame} fps={fps} />}
      {beat.layout === "comparison" && <ComparisonLayout title={payload.title} items={payload.items} frame={frame} fps={fps} />}
      {beat.layout === "timeline" && <SequenceLayout title={payload.title} items={payload.items} frame={frame} fps={fps} kind="timeline" />}
      {beat.layout === "flow" && <SequenceLayout title={payload.title} items={payload.items} frame={frame} fps={fps} kind="flow" />}
      {beat.layout === "data" && <DataLayout title={payload.title} items={payload.items} frame={frame} fps={fps} progress={progress} />}
      {beat.layout === "checklist" && <ChecklistLayout title={payload.title} items={payload.items} frame={frame} fps={fps} progress={progress} />}
      {beat.layout === "conclusion" && <ConclusionLayout title={payload.title} items={payload.items} frame={frame} fps={fps} />}
    </div>
  );
};

function contentFor(beat: TimedVisualBeat) {
  const candidates = [...beat.onScreenText, ...beat.visualIntent.emphasis].map((item) => item.trim()).filter(Boolean);
  const title = candidates[0] ?? firstClause(beat.narration, 28);
  const items = unique(candidates.slice(1)).slice(0, 5);
  return { title, items: items.length ? items : [firstClause(beat.narration, 38)] };
}

function Ambient({ accent, progress }: { accent: string; progress: number }) {
  return (
    <>
      <div style={{ position: "absolute", left: -104, top: 166, width: 410, height: 410, borderRadius: "50%", background: accent, opacity: 0.11, filter: "blur(72px)", transform: `scale(${0.92 + progress * 0.12})` }} />
      <div style={{ position: "absolute", right: 20, top: 42, width: 144, height: 144, border: `2px solid ${accent}2e`, borderRadius: 38, transform: `rotate(${12 + progress * 14}deg)` }} />
      <div style={{ position: "absolute", right: 85, bottom: 52, width: 38, height: 38, borderRadius: "50%", background: accent, opacity: 0.75 }} />
    </>
  );
}

function BeatHeader({ beat, title, frame }: { beat: TimedVisualBeat; title: string; frame: number }) {
  const { fps } = useVideoConfig();
  const reveal = spring({ frame, fps, config: { damping: 18, stiffness: 118 } });
  return (
    <div style={{ position: "relative", zIndex: 2, display: "flex", alignItems: "center", justifyContent: "space-between", gap: 26, opacity: reveal, transform: `translateY(${interpolate(reveal, [0, 1], [-16, 0])}px)` }}>
      <div style={{ display: "inline-flex", alignItems: "center", gap: 11, padding: "10px 16px", borderRadius: 999, background: "rgba(255,252,246,.82)", border: "1px solid rgba(64,51,33,.10)", boxShadow: "0 12px 30px rgba(73,53,24,.08)", color: "#6f6251", fontSize: 22, fontWeight: 800 }}>
        <span style={{ width: 12, height: 12, borderRadius: "50%", background: ACCENTS[beat.order % ACCENTS.length] }} />
        {layoutLabel(beat.layout)}
      </div>
      <div style={{ maxWidth: 560, color: "#71685d", fontSize: 22, fontWeight: 800, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{title}</div>
    </div>
  );
}

function TitleLayout({ title, items, description, frame, fps }: LayoutProps & { description: string }) {
  const main = spring({ frame: Math.max(0, frame - 6), fps, config: { damping: 20, stiffness: 110 } });
  return (
    <div style={{ position: "relative", zIndex: 1, height: "calc(100% - 62px)", display: "grid", gridTemplateColumns: "1.32fr .68fr", alignItems: "center", gap: 56 }}>
      <div style={{ transform: `translateY(${interpolate(main, [0, 1], [30, 0])}px)`, opacity: main }}>
        <div style={{ color: "#715f4d", fontSize: 28, fontWeight: 900, letterSpacing: 2 }}>这次真正要讲清楚的是</div>
        <h1 style={{ margin: "24px 0 0", fontSize: 100, lineHeight: 1.04, letterSpacing: -3, maxWidth: 1080, fontWeight: 950 }}>{title}</h1>
        <p style={{ maxWidth: 900, margin: "34px 0 0", color: "#665d54", fontSize: 32, lineHeight: 1.45, fontWeight: 750 }}>{shorten(description, 54)}</p>
      </div>
      <div style={{ display: "grid", gap: 16 }}>
        {items.slice(0, 4).map((item, index) => <KineticChip key={`${item}-${index}`} text={item} index={index} frame={frame} fps={fps} />)}
      </div>
    </div>
  );
}

function SourceCardLayout({ title, items, narration, frame, fps }: LayoutProps & { narration: string }) {
  const card = spring({ frame: Math.max(0, frame - 8), fps, config: { damping: 17, stiffness: 105 } });
  return (
    <div style={{ position: "relative", zIndex: 1, display: "grid", gridTemplateColumns: "0.88fr 1.12fr", alignItems: "center", gap: 44, height: "calc(100% - 54px)" }}>
      <div style={{ alignSelf: "center" }}>
        <div style={{ color: "#2f74ff", fontSize: 28, fontWeight: 900 }}>素材证据</div>
        <h2 style={{ margin: "20px 0 0", fontSize: 72, lineHeight: 1.12, letterSpacing: -1.4 }}>{title}</h2>
        <div style={{ marginTop: 30, display: "flex", gap: 12, flexWrap: "wrap" }}>{items.slice(0, 3).map((item, index) => <KineticChip key={`${item}-${index}`} text={item} index={index} frame={frame} fps={fps} compact />)}</div>
      </div>
      <div style={{ minHeight: 444, padding: "52px 58px", borderRadius: 32, background: "rgba(255,253,249,.88)", border: "1px solid rgba(255,255,255,.92)", boxShadow: "0 32px 80px rgba(74,54,26,.16)", opacity: card, transform: `rotate(${interpolate(card, [0, 1], [-2.6, 0])}deg) translateX(${interpolate(card, [0, 1], [42, 0])}px)` }}>
        <div style={{ color: "#8b2cff", fontSize: 72, fontWeight: 950, lineHeight: 0.7 }}>“</div>
        <div style={{ marginTop: 20, fontSize: 48, lineHeight: 1.32, fontWeight: 900 }}>{shorten(firstClause(narration, 78), 78)}</div>
        <div style={{ marginTop: 36, paddingTop: 22, borderTop: "1px solid rgba(74,54,26,.12)", color: "#7b7063", fontSize: 24, fontWeight: 800 }}>基于已选择素材提炼，不直接搬运原表达</div>
      </div>
    </div>
  );
}

function ComparisonLayout({ title, items, frame, fps }: LayoutProps) {
  const left = items[0] ?? "方案 A";
  const right = items[1] ?? "方案 B";
  const connector = spring({ frame: Math.max(0, frame - 16), fps, config: { damping: 16, stiffness: 110 } });
  return (
    <div style={{ position: "relative", zIndex: 1, height: "calc(100% - 56px)" }}>
      <h2 style={{ margin: "48px 0 38px", fontSize: 72, lineHeight: 1.08 }}>{title}</h2>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 164px 1fr", alignItems: "center", gap: 26 }}>
        <ComparisonCard label="先看这一边" text={left} index={0} frame={frame} fps={fps} />
        <div style={{ display: "grid", placeItems: "center", opacity: connector, transform: `scale(${interpolate(connector, [0, 1], [.72, 1])})` }}>
          <div style={{ width: 112, height: 112, borderRadius: "50%", display: "grid", placeItems: "center", background: "#111827", color: "#fff", fontSize: 30, fontWeight: 950, boxShadow: "0 20px 40px rgba(17,24,39,.24)" }}>VS</div>
        </div>
        <ComparisonCard label="再看另一边" text={right} index={1} frame={frame} fps={fps} />
      </div>
      {items[2] && <div style={{ marginTop: 30, textAlign: "center", color: "#685f55", fontSize: 30, fontWeight: 850 }}>{items[2]}</div>}
    </div>
  );
}

function SequenceLayout({ title, items, frame, fps, kind }: LayoutProps & { kind: "timeline" | "flow" }) {
  const nodes = items.slice(0, 5);
  return (
    <div style={{ position: "relative", zIndex: 1, height: "calc(100% - 56px)" }}>
      <h2 style={{ margin: "50px 0 54px", fontSize: 72, lineHeight: 1.08 }}>{title}</h2>
      <div style={{ position: "relative", display: "grid", gridTemplateColumns: `repeat(${Math.max(nodes.length, 1)}, minmax(0, 1fr))`, gap: 18, alignItems: "center" }}>
        {nodes.map((item, index) => <SequenceNode key={`${item}-${index}`} item={item} index={index} total={nodes.length} frame={frame} fps={fps} kind={kind} />)}
      </div>
    </div>
  );
}

function DataLayout({ title, items, frame, fps, progress }: LayoutProps & { progress: number }) {
  return (
    <div style={{ position: "relative", zIndex: 1, display: "grid", gridTemplateColumns: "0.84fr 1.16fr", gap: 54, alignItems: "center", height: "calc(100% - 54px)" }}>
      <div>
        <div style={{ color: "#139c72", fontSize: 27, fontWeight: 900 }}>把判断拆成指标</div>
        <h2 style={{ margin: "22px 0 0", fontSize: 76, lineHeight: 1.08 }}>{title}</h2>
        <p style={{ color: "#71685d", fontSize: 29, lineHeight: 1.45, fontWeight: 750 }}>先看信息，再做选择；每一项都跟着口播推进。</p>
      </div>
      <div style={{ display: "grid", gap: 18 }}>
        {items.slice(0, 4).map((item, index) => <DataRow key={`${item}-${index}`} text={item} index={index} frame={frame} fps={fps} progress={progress} />)}
      </div>
    </div>
  );
}

function ChecklistLayout({ title, items, frame, fps, progress }: LayoutProps & { progress: number }) {
  const active = Math.min(items.length - 1, Math.floor(progress * Math.max(items.length, 1)));
  return (
    <div style={{ position: "relative", zIndex: 1, display: "grid", gridTemplateColumns: "0.72fr 1.28fr", gap: 58, alignItems: "center", height: "calc(100% - 54px)" }}>
      <div><div style={{ color: "#e6651c", fontSize: 27, fontWeight: 900 }}>落到可执行的清单</div><h2 style={{ margin: "20px 0 0", fontSize: 74, lineHeight: 1.1 }}>{title}</h2></div>
      <div style={{ display: "grid", gap: 14 }}>
        {items.slice(0, 5).map((item, index) => <ChecklistRow key={`${item}-${index}`} item={item} index={index} active={index === active} frame={frame} fps={fps} />)}
      </div>
    </div>
  );
}

function ConclusionLayout({ title, items, frame, fps }: LayoutProps) {
  const statement = spring({ frame: Math.max(0, frame - 8), fps, config: { damping: 20, stiffness: 100 } });
  return (
    <div style={{ position: "relative", zIndex: 1, height: "calc(100% - 56px)", display: "grid", placeItems: "center", textAlign: "center" }}>
      <div style={{ maxWidth: 1320, opacity: statement, transform: `scale(${interpolate(statement, [0, 1], [.9, 1])})` }}>
        <div style={{ color: "#8b2cff", fontSize: 28, fontWeight: 950, letterSpacing: 3 }}>最后记住这一点</div>
        <h2 style={{ margin: "24px 0 0", fontSize: 92, lineHeight: 1.08, letterSpacing: -2 }}>{title}</h2>
        <div style={{ marginTop: 46, display: "flex", justifyContent: "center", flexWrap: "wrap", gap: 16 }}>{items.slice(0, 4).map((item, index) => <KineticChip key={`${item}-${index}`} text={item} index={index} frame={frame} fps={fps} />)}</div>
      </div>
    </div>
  );
}

type LayoutProps = { title: string; items: string[]; frame: number; fps: number };

function KineticChip({ text, index, frame, fps, compact = false }: { text: string; index: number; frame: number; fps: number; compact?: boolean }) {
  const reveal = spring({ frame: Math.max(0, frame - 14 - index * 9), fps, config: { damping: 16, stiffness: 140 } });
  const accent = ACCENTS[index % ACCENTS.length]!;
  return <span style={{ display: "inline-block", padding: compact ? "10px 16px" : "15px 22px", borderRadius: 999, background: `${accent}12`, border: `1px solid ${accent}38`, color: accent, fontSize: compact ? 23 : 28, lineHeight: 1.2, fontWeight: 900, opacity: reveal, transform: `translateY(${interpolate(reveal, [0, 1], [18, 0])}px) scale(${interpolate(reveal, [0, 1], [.88, 1])})` }}>{shorten(text, compact ? 16 : 22)}</span>;
}

function ComparisonCard({ label, text, index, frame, fps }: { label: string; text: string; index: number; frame: number; fps: number }) {
  const reveal = spring({ frame: Math.max(0, frame - 6 - index * 12), fps, config: { damping: 16, stiffness: 118 } });
  const accent = ACCENTS[index ? 1 : 0]!;
  return <div style={{ minHeight: 332, padding: "36px 42px", borderRadius: 30, background: "rgba(255,253,249,.86)", border: `2px solid ${accent}24`, boxShadow: `0 24px 64px ${accent}18`, opacity: reveal, transform: `translateX(${interpolate(reveal, [0, 1], [index ? 42 : -42, 0])}px)` }}><div style={{ color: accent, fontSize: 25, fontWeight: 900 }}>{label}</div><div style={{ marginTop: 46, fontSize: 54, lineHeight: 1.18, fontWeight: 950 }}>{shorten(text, 28)}</div></div>;
}

function SequenceNode({ item, index, total, frame, fps, kind }: { item: string; index: number; total: number; frame: number; fps: number; kind: "timeline" | "flow" }) {
  const reveal = spring({ frame: Math.max(0, frame - 8 - index * 13), fps, config: { damping: 16, stiffness: 118 } });
  const accent = ACCENTS[index % ACCENTS.length]!;
  return <div style={{ position: "relative", minHeight: 260, padding: "28px 24px", borderRadius: 26, background: "rgba(255,253,249,.82)", border: `1px solid ${accent}32`, boxShadow: "0 18px 44px rgba(72,52,23,.10)", opacity: reveal, transform: `translateY(${interpolate(reveal, [0, 1], [30, 0])}px)` }}><div style={{ width: 52, height: 52, borderRadius: kind === "timeline" ? "50%" : 16, display: "grid", placeItems: "center", background: `${accent}14`, color: accent, fontSize: 26, fontWeight: 950 }}>{index + 1}</div><div style={{ marginTop: 34, fontSize: 34, lineHeight: 1.24, fontWeight: 900 }}>{shorten(item, 16)}</div>{index < total - 1 && <div style={{ position: "absolute", top: "50%", right: -18, width: 18, height: 3, background: `${accent}70`, transform: "translateY(-50%)" }} />}</div>;
}

function DataRow({ text, index, frame, fps, progress }: { text: string; index: number; frame: number; fps: number; progress: number }) {
  const reveal = spring({ frame: Math.max(0, frame - index * 10), fps, config: { damping: 16, stiffness: 120 } });
  const accent = ACCENTS[index % ACCENTS.length]!;
  const bar = Math.min(1, Math.max(0, (progress * 1.25 - index * 0.12) / 0.88));
  return <div style={{ padding: "20px 26px", borderRadius: 20, background: "rgba(255,253,249,.8)", border: "1px solid rgba(63,47,26,.09)", opacity: reveal, transform: `translateX(${interpolate(reveal, [0, 1], [26, 0])}px)` }}><div style={{ display: "flex", justifyContent: "space-between", gap: 20, fontSize: 29, fontWeight: 900 }}><span>{shorten(text, 24)}</span><span style={{ color: accent }}>0{index + 1}</span></div><div style={{ height: 10, marginTop: 16, borderRadius: 99, background: "rgba(58,43,23,.08)", overflow: "hidden" }}><div style={{ height: "100%", width: `${Math.max(12, Math.round(bar * (58 + index * 10)))}%`, borderRadius: 99, background: accent }} /></div></div>;
}

function ChecklistRow({ item, index, active, frame, fps }: { item: string; index: number; active: boolean; frame: number; fps: number }) {
  const reveal = spring({ frame: Math.max(0, frame - index * 9), fps, config: { damping: 16, stiffness: 126 } });
  const accent = ACCENTS[index % ACCENTS.length]!;
  return <div style={{ display: "grid", gridTemplateColumns: "58px 1fr", gap: 18, alignItems: "center", minHeight: 78, padding: "14px 20px", borderRadius: 18, background: active ? "rgba(255,253,249,.94)" : "rgba(255,253,249,.52)", border: active ? `2px solid ${accent}45` : "1px solid rgba(63,47,26,.10)", boxShadow: active ? `0 16px 34px ${accent}18` : "none", opacity: reveal, transform: `translateX(${interpolate(reveal, [0, 1], [30, 0])}px) scale(${active ? 1.018 : 1})` }}><span style={{ width: 42, height: 42, borderRadius: 14, display: "grid", placeItems: "center", background: `${accent}18`, color: accent, fontSize: 23, fontWeight: 950 }}>{index + 1}</span><span style={{ fontSize: 31, lineHeight: 1.2, fontWeight: active ? 950 : 800, color: active ? "#111827" : "#71685d" }}>{shorten(item, 27)}</span></div>;
}

function motionOffset(motion: TimedVisualBeat["motion"], enter: number) {
  const offset = interpolate(enter, [0, 1], [1, 0]);
  if (motion === "compare") return { x: 0, y: 14 * offset, scale: 0.97 + 0.03 * enter };
  if (motion === "sequence") return { x: 30 * offset, y: 0, scale: 1 };
  if (motion === "highlight") return { x: 0, y: 0, scale: 0.95 + 0.05 * enter };
  return { x: 0, y: 26 * offset, scale: 1 };
}

function layoutLabel(layout: TimedVisualBeat["layout"]) {
  return ({ title: "开场问题", "source-card": "来源证据", comparison: "关键对比", timeline: "时间顺序", flow: "工作流程", data: "信息拆解", checklist: "行动清单", conclusion: "结论回收" })[layout];
}

function unique(values: string[]) {
  return [...new Set(values)];
}

function shorten(value: string, max: number) {
  return value.length <= max ? value : `${value.slice(0, Math.max(1, max - 1))}…`;
}
