# Synchronized Production Pipeline Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Turn research into a publishable Chinese explainer whose script, neural voice, subtitles, and visuals share one timed narrative plan.

**Architecture:** Replace the four fixed chapter placeholders with a model-written sequence of small narration beats. After voice generation, actual beat durations become the sole production timeline; captions and Remotion visuals consume that same artifact. Rendering is blocked until content, audio, subtitle, visual, and timing gates pass.

**Tech Stack:** Next.js App Router, TypeScript, Zod, Qwen via OpenAI-compatible Bailian API, Edge Neural TTS, FFmpeg/ffprobe, Remotion.

---

### Task 1: Define a single timed narrative contract

**Files:**
- Create: `packages/shared/types/narrative.ts`
- Create: `packages/shared/schemas/narrative.ts`
- Modify: `packages/shared/index.ts`
- Test: `packages/shared/narrative.test.ts`

1. Define `NarrationBeat` with a stable ID, spoken Chinese copy, source/evidence references, screen copy, visual intent, and optional measured start/end time.
2. Define `NarrativeTimeline` with target duration, beat list, and content-quality metadata.
3. Validate ordered non-overlapping timing, public Chinese copy, unique IDs, and non-empty visual intent.
4. Add failing tests for duplicate IDs, invalid timing, and a valid five-minute timeline; then implement the minimal schema.

### Task 2: Make Qwen write evidence-backed, duration-aware scripts

**Files:**
- Modify: `packages/agents/script/ScriptAgent.ts`
- Create: `packages/agents/script/ScriptWriterAgent.ts`
- Test: `packages/agents/script/*.test.ts`

1. Convert the script stage to an async model-backed writer.
2. Pass video understanding, insight, sources, target duration, persona, and source IDs to Qwen.
3. Require structured JSON beats, evidence linkage, visual intent, and a target Chinese character budget.
4. Reject generic placeholders, missing evidence for core claims, insufficient beats, and short scripts before downstream production.
5. Keep a deterministic safe fallback only for offline mode; it must be visibly blocked from release-quality rendering.

### Task 3: Produce natural voice and a real timed subtitle source

**Files:**
- Modify: `packages/shared/schemas/project.ts`
- Modify: `packages/shared/types/project.ts`
- Modify: `packages/voice-runtime/VoiceProvider.ts`
- Modify: `packages/voice-runtime/LocalVoiceProviders.ts`
- Create: `packages/voice-runtime/TimelineVoiceDirector.ts`
- Modify: `packages/agents/voice/VoiceAgent.ts`
- Test: `packages/voice-runtime/*.test.ts`

1. Make Edge Neural the production default; keep macOS `say` only as an explicit development fallback.
2. Expose provider, voice, speed, and delivery style through one request contract.
3. Generate/measure one audio unit per narration beat and concatenate them in order.
4. Use measured beat durations to create the authoritative caption timing; split captions on Chinese punctuation rather than raw character boundaries.
5. Add tests proving preview and final use the same voice configuration, captions do not cut words, and measured beat timing covers the audio.

### Task 4: Convert narration beats to actual visual beats

**Files:**
- Modify: `packages/agents/storyboard/StoryboardAgent.ts`
- Modify: `packages/agents/animation-plan/AnimationPlanningAgent.ts`
- Modify: `packages/agents/visual/VisualDirector.ts` or equivalent visual planner
- Test: `packages/agents/**/*storyboard*.test.ts`

1. Generate visual beats from narration beat IDs, not one scene per chapter.
2. Require 3–8 second content-driven beats and select from a controlled visual grammar: source card, comparison, scorecard, process, timeline, quote, product abstraction, and conclusion.
3. Preserve a one-to-one relationship between the timed narration beat and the corresponding visual input.
4. Fail visual QA for repeated layouts, missing beat coverage, or any unmotivated static interval longer than six seconds.

### Task 5: Render only the canonical timeline

**Files:**
- Modify: `packages/remotion/templates/TechExplainerLandscapeTemplate.tsx`
- Modify: `packages/remotion/components/SubtitleRenderer.tsx`
- Add/modify: `packages/remotion/scenes/*`
- Test: `packages/remotion/**/*.test.tsx` or a renderer contract test

1. Remove the global periodic opacity animation.
2. Pass timed beats and timed captions to Remotion as props.
3. Render captions from the canonical caption list, never by redistributing scene text.
4. Trigger layout/motion changes only at semantic beat boundaries.
5. Add scene-specific motion and information progression so consecutive beats visibly differ.

### Task 6: Integrate workflow, user controls, and production QA

**Files:**
- Modify: `packages/workflow/WorkflowRunner.ts`
- Modify: `packages/agents/quality/QualityAgent.ts`
- Modify: `apps/studio/components/StudioShell.tsx`
- Modify: `apps/studio/app/api/voice/preview/route.ts`
- Test: `packages/workflow/*.test.ts`, `apps/studio/tests/*.test.ts`

1. Persist the canonical timeline as a first-class project artifact and feed it through script, voice, animation, render, and quality stages.
2. Show users a meaningful voice selection and a real-script 10–15 second preview; do not expose operational logs.
3. Show the final player only after the canonical quality gate passes; otherwise show simple user-facing rework guidance.
4. Block release unless the final duration, evidence coverage, caption timing, beat coverage, and visual repetition thresholds pass.

### Task 7: End-to-end acceptance run

**Files:**
- Generated only: `storage/projects/<project>/...`

1. Run a 20–30 second golden sample first and review the voice, captions, and visual beat changes.
2. Run the selected project through the full target duration only after the sample passes.
3. Verify 5-minute audio is 285–315 seconds, subtitle/audio skew is ≤250ms, visual/voice beat skew is ≤300ms, and no visual repeats more than twice consecutively.
4. Extract and inspect opening, middle, and closing frames; listen to matching audio samples; run the full automated test/build suite.
