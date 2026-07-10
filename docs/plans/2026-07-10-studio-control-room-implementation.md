# Studio Control Room Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Turn the local video studio into a clear, responsive production control room with a reliable idea/link input path and visible workflow state.

**Architecture:** Keep the existing local-first filesystem workflow. Extend the shared request contract with an optional direct source URL, convert it into a traceable discovery candidate before broad search, and make the frontend operate against explicit API success/error states. The UI remains a three-column desktop workspace but collapses deliberately on smaller screens.

**Tech Stack:** Next.js App Router, React, TypeScript, Tailwind CSS, Zod, local JSON project storage.

---

### Task 1: Preserve direct-link intent through the workflow

**Files:**
- Modify: `packages/shared/types/project.ts`
- Modify: `packages/shared/schemas/project.ts`
- Modify: `packages/agents/discovery/DiscoveryAgent.ts`
- Modify: `apps/studio/components/StudioShell.tsx`

**Steps:**
1. Add an optional `source_url` to the request type and schema.
2. Submit a validated URL from link mode instead of treating it only as a topic string.
3. Make discovery return the pasted URL as the first candidate with URL-derived platform metadata.
4. Keep broad discovery as a fallback/enrichment path.

### Task 2: Add explicit workflow action state

**Files:**
- Modify: `apps/studio/components/StudioShell.tsx`
- Modify: `apps/studio/app/api/workflow/route.ts`
- Modify: `apps/studio/app/api/projects/[projectId]/step/route.ts`

**Steps:**
1. Return actionable request errors from workflow endpoints.
2. Add guarded request helpers in the studio shell.
3. Add per-stage run controls and a non-blocking activity/error notice.
4. Refresh the selected project and project dock only after confirmed API success.

### Task 3: Recompose the workbench for hierarchy and responsive use

**Files:**
- Modify: `apps/studio/components/StudioShell.tsx`
- Modify: `apps/studio/app/globals.css`

**Steps:**
1. Surface a project status strip with current stage, progress, and next action.
2. Refine visual spacing, focus styles, empty states, and motion preferences.
3. Make the fixed-height three-column layout collapse into a usable stacked workspace below desktop width.
4. Ensure all new controls carry labels and disabled states.

### Task 4: Verify the production baseline

**Files:**
- No production-file changes expected.

**Steps:**
1. Run `npm run typecheck`.
2. Run `npm run build`.
3. Inspect the resulting app in a browser or report any local runtime limitation.

### Task 5: Make output settings experiential

**Files:**
- Create: `apps/studio/app/api/voice/preview/route.ts`
- Modify: `apps/studio/components/StudioShell.tsx`

**Steps:**
1. Generate a short, disposable preview clip using the same macOS voice family used by final production.
2. Add a clearly labelled voice-preview control next to the voice selector.
3. Render a live miniature subtitle frame driven by the selected length, size, and color.
4. Verify both the preview endpoint and UI build locally.
