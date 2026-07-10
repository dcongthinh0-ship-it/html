# Local Explainer Studio Design

## Direction

Build a local-first monorepo product for generating 16:9 Chinese original animated explainer videos from overseas trend research. The UI uses a macOS Finder-inspired project tree so local files feel concrete and inspectable, while the right side is a dense professional review center for workflow control.

## Architecture

- `apps/studio`: Next.js local web interface and API routes.
- `packages/storage`: file-system project store under `storage/projects/{project_id}`.
- `packages/workflow`: local job runner, step state, locks, resumable workflow.
- `packages/agents`: discovery, research, insight, script, storyboard, animation, voice, render, quality agents.
- `packages/llm`: OpenAI-compatible provider abstraction with Bailian support through environment variables.
- `packages/remotion`: props-driven Remotion template and scene component skeletons.
- `packages/video`: TTS, FFmpeg and subtitle utilities.

## Data

No database is used. Each project writes `manifest.json`, `request.json`, `state.json`, structured step outputs, generated text, render commands, and logs. The UI reads these same files through local API routes.

## Verification

The first implementation should pass TypeScript checks, create a project from CLI, run the offline workflow, and start the Next.js Studio locally.
