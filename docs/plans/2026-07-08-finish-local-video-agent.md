# Finish Local Video Agent Implementation Plan

**Goal:** Finish the local animated explainer agent as one unified studio with two input modes, model-backed understanding, traceable sources, Remotion preview/render planning, TTS/subtitle outputs, and quality checks.

**Architecture:** Keep one workflow pipeline. The left-side entry only decides whether discovery starts from a broad idea or a pasted link. All later stages share the same project storage, agents, Remotion props, voice plan, render plan, and quality report.

**Tech Stack:** Next.js app router, React, TypeScript, local file storage, yt-dlp/gallery-dl providers, OpenAI-compatible LLM API, Remotion templates.

---

### Task 1: Local Model Settings

**Files:**
- Create: `packages/llm/LocalLLMSettings.ts`
- Modify: `packages/llm/LLMConfig.ts`
- Modify: `apps/studio/app/api/settings/llm/route.ts`
- Modify: `apps/studio/components/StudioShell.tsx`

**Steps:**
1. Add a local `.env.local` reader/writer that stores `OPENAI_API_KEY`, `OPENAI_BASE_URL`, `OPENAI_MODEL`, and optional `LLM_PROVIDER`.
2. Update LLM config status to read local settings before environment variables.
3. Add `POST /api/settings/llm` to save settings and return masked status.
4. Add a compact settings panel in the studio header/right rail.
5. Verify with `npm run typecheck`, `npm --workspace apps/studio run build`, and `POST /api/llm/test`.

### Task 2: Model Understanding Quality

**Files:**
- Modify: `packages/agents/understanding/VideoUnderstandingAgent.ts`
- Modify: `packages/agents/insight/InsightAgent.ts`
- Modify: `packages/agents/script/ScriptAgent.ts`
- Modify: `apps/studio/components/StudioShell.tsx`

**Steps:**
1. Harden JSON parsing and fallback for model output.
2. Keep source titles only in traceability views, not public script/animation copy.
3. Show video understanding details in the insight panel.
4. Verify by running `npm run step -- --project <id> --step insight`.

### Task 3: Remotion Preview And Animation Contract

**Files:**
- Modify: `packages/agents/animation-plan/AnimationPlanningAgent.ts`
- Modify: `packages/remotion/templates/TechExplainerLandscapeTemplate.tsx`
- Modify: `apps/studio/components/StudioShell.tsx`

**Steps:**
1. Show real animation props and scene timeline in the frontend.
2. Add more scene layouts to the template where possible.
3. Keep generated model output as JSON props only.
4. Verify with typecheck/build and animation step.

### Task 4: TTS, Subtitles, Render Outputs

**Files:**
- Modify: `packages/agents/voice/VoiceAgent.ts`
- Modify: `packages/agents/render/RenderAgent.ts`
- Modify: `packages/workflow/WorkflowRunner.ts`
- Create or modify scripts if needed.

**Steps:**
1. Generate reliable SRT/VTT/voice timing locally from script.
2. Generate executable render and ffmpeg commands.
3. Detect whether optional binaries are installed and write readable status.
4. Verify voice/render steps.

### Task 5: Quality Checks

**Files:**
- Modify: `packages/agents/quality/QualityAgent.ts`
- Modify: `packages/workflow/WorkflowRunner.ts`
- Modify: `apps/studio/components/StudioShell.tsx`

**Steps:**
1. Score source traceability, public copy language, subtitle length, scene count, and render readiness.
2. Surface problems and suggestions in the delivery panel.
3. Verify quality step and frontend build.
