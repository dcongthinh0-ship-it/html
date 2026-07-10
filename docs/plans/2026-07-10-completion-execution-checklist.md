# Multi-Agent Video Studio Completion Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use executing-plans to implement this plan task-by-task.

**Goal:** Complete the discussed multi-agent production architecture, preserve the simple creator UI, and finish with a stronger multi-platform social-media discovery agent.

**Architecture:** Keep the modular TypeScript monolith as the control plane. Add a durable DAG workflow engine, versioned skill and tool/MCP adapters, a manager-style agent catalogue, a Python media-worker contract, and feature-isolated upload UI. Migrate current functions behind compatibility adapters before replacing their behavior.

**Tech Stack:** TypeScript, Zod, Node test runner, Next.js, Remotion, FFmpeg, Python worker scripts, OpenAI-compatible LLM APIs.

---

## Execution checklist

### Foundation already complete

- [x] Domain contracts for projects, assets, evidence, tasks, attempts and checkpoints.
- [x] Asset service with local/remote assets, SHA-256 dedupe and validation.
- [x] Agent Runtime with versioned definitions, registry, guardrails and legacy adapters.

### Batch 02 — orchestration and extensibility

- [x] **Task 1: Durable workflow engine**
  - Create `packages/workflow-engine/**`.
  - Define versioned WorkflowDefinition and DAG validation.
  - Execute dependency-ready nodes in parallel.
  - Persist snapshots/checkpoints through a repository contract.
  - Support retry, pause, resume, cancel, locked nodes and idempotent outputs.
  - Tests: cycles, dependency order, parallel execution, retry and resume.

- [x] **Task 2: Versioned Skill catalogue**
  - Create `packages/skill-runtime/**`.
  - Define SkillDefinition with instructions, input/output schemas, tools and evaluation rubric.
  - Load skills from code or Markdown frontmatter.
  - Add registry, semantic version resolution and prompt compilation.
  - Tests: load, validation, duplicate versions and deterministic prompt output.

- [x] **Task 3: Tool registry implementation and MCP adapter**
  - Extend `packages/agent-runtime` with a concrete ToolRegistry.
  - Create `packages/mcp-tools/**` with transport-neutral MCP client contract and tool adapter.
  - Add local function-tool adapter and input/output validation.
  - Tests: local tool calls, MCP tool mapping, schema rejection and error normalization.

- [x] **Task 4: Upload API and feature-isolated intake UI**
  - Add `POST/GET /api/projects/[projectId]/assets`.
  - Use AssetService and project-local asset storage.
  - Create `apps/studio/features/intake/**` for idea, link and file inputs.
  - Keep `StudioShell` as composition only.
  - Tests: valid file, duplicate file, oversized/blocked file and project isolation.

### Batch 03 — real agent team

- [x] **Task 5: Agent catalogue and skill definitions**
  - Create `packages/agent-catalog/**`.
  - Implement Director, Scout, Researcher, FactChecker, Strategist, Audience, Counterpoint, Writer, ScriptCritic, VisualDirector, Storyboard, AssetPlanner, VoiceDirector and QADirector definitions.
  - Give every agent a versioned skill, structured output, budget and quality guardrails.
  - Wrap existing functions as fallback tools rather than deleting them.

- [x] **Task 6: Director-managed workflow**
  - Create `packages/workflow-definitions/**`.
  - Define the default landscape explainer graph.
  - Add research and script review loops with maximum attempts.
  - Add targeted QA return paths for facts, script, visuals and audio.
  - Route deterministic media steps through code, not free-form agent decisions.

- [x] **Task 7: Model routing, trace and budget**
  - Extend `packages/llm/**` with ModelRouter policies by capability/cost.
  - Record agent, model, prompt version, tool calls, tokens, cost and duration.
  - Enforce per-project and per-node budgets.
  - Preserve provider independence for OpenAI-compatible APIs.

- [x] **Task 8: Python media worker contract**
  - Create `workers/media-python/**`.
  - Add JSON request/response protocol, health check and TypeScript client.
  - Implement initial operations: transcript normalization, audio probe and optional ASR adapter.
  - Add timeout and graceful fallback when Python dependencies are unavailable.

### Batch 04 — media production quality

- [x] **Task 9: Shot-level visual pipeline**
  - Add line/beat segmentation and shot schemas.
  - Add Remotion scene registry with component-specific input schemas.
  - Make VisualDirector select registered scenes and emit validated props.
  - Add visual QA for text overflow, repetition and unsupported layouts.

- [x] **Task 10: Provider-based voice and subtitle alignment**
  - Introduce VoiceProvider registry with real capability discovery.
  - Hide unavailable voices and keep preview/final provider identical.
  - Add optional Edge/cloud/local providers behind the same contract.
  - Add sentence timing and subtitle alignment validation.

- [x] **Task 11: Real render and final QA**
  - Execute Remotion and FFmpeg instead of only writing commands.
  - Persist render progress and final assets.
  - Detect missing audio, zero-byte output, duration mismatch and render failure.
  - Run final QA and return targeted rework decisions.

### Batch 05 — evaluation and final social discovery upgrade

- [x] **Task 12: Evaluation baseline and regression suite**
  - Create `packages/evaluation/**` with fixed project fixtures.
  - Score evidence coverage, originality, script readability, shot diversity, subtitle alignment and render readiness.
  - Compare agent/skill/model versions.

- [x] **Task 13: Multi-social discovery agent upgrade (final task)**
  - Add provider capability registry for YouTube, TikTok, Instagram, X, Bilibili, Douyin, GitHub, Product Hunt, Hacker News and generic Web.
  - Separate search, direct-link inspection, metadata enrichment, transcript/comment extraction and ranking.
  - Run providers concurrently with per-provider timeout and graceful degradation.
  - Normalize URLs and deduplicate cross-posted content.
  - Score relevance, freshness, engagement confidence, source credibility, domestic potential, animation potential and copyright risk.
  - Prevent placeholder/example sources from passing the production evidence gate.
  - Persist provider diagnostics internally while showing only useful sources to creators.
  - Tests: provider failure, duplicate URLs, direct links, stale content, missing metrics and ranking stability.

### Final verification

- [x] All package unit tests pass.
- [x] Existing workflow compatibility tests pass.
- [x] TypeScript typecheck passes.
- [x] Python worker tests pass when Python is available.
- [x] Next.js production build passes.
- [x] Local studio opens and existing projects remain readable.
- [x] Idea input verified with real multi-source discovery; file input verified through upload, dedupe and asset inspection; the complete Director/render path is covered by integration tests with an isolated command runner.

## Execution constraints

- No destructive migration of existing `storage/projects` data.
- No raw model-generated TSX in the normal animation path.
- No user-facing technical logs or tool errors.
- No unbounded agent loops; every review loop has budget, timeout and maximum attempts.
- No arbitrary user-loaded plugin code; extensions use typed, reviewed registries.
- Because this directory is not a Git repository, worktree/commit steps are unavailable; parallel tasks must use non-overlapping directories.
