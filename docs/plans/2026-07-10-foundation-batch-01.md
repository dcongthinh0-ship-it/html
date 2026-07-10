# Foundation Batch 01 Execution Plan

## Goal

Introduce the first extensibility contracts without changing current user-visible behavior or replacing the existing workflow.

## Scope

| Task | Owner | Files | Acceptance |
|---|---|---|---|
| Core domain contracts | domain foundation | `packages/domain/**` | Versioned, validated Asset/Evidence/Task types with tests |
| Unified asset foundation | asset foundation | `packages/assets/**` | Local/remote assets, hashing, dedupe, policy validation and tests |
| Agent runtime foundation | agent runtime foundation | `packages/agent-runtime/**` | Typed agents/tools/guardrails/registry/legacy adapter and tests |
| Integration | root | root config and compatibility exports only | All packages resolve under workspace TypeScript configuration |
| Verification | root | scripts/package metadata | Existing typecheck/build plus all foundation tests pass |

## Guardrails

- No user-facing page changes in this batch.
- No replacement of `WorkflowRunner` yet.
- No database or project-storage migration yet.
- No new third-party agent framework dependency.
- Existing `@hot-explainer/shared` contracts remain compatible.
- New code must use structured schemas and versioned identifiers.

## Next Batch Dependency

Batch 02 will wrap one existing agent with `LegacyAgentAdapter`, define the first versioned workflow graph, and add the upload API on top of AssetService. It starts only after this batch passes full verification.
