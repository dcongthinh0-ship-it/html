import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { AgentTraceRecorder, BudgetExceededError, BudgetLedger, ModelPolicyRouter, type AgentCallTrace, type ModelProfile } from "./index";

const profiles: ModelProfile[] = [
  { id: "fast", provider: "compatible", model: "fast", capabilities: ["fast", "structured-output"], quality: 6, inputCostPerMillion: 0.2, outputCostPerMillion: 0.8, contextWindow: 32_000 },
  { id: "smart", provider: "compatible", model: "smart", capabilities: ["reasoning", "writing", "structured-output"], quality: 9, inputCostPerMillion: 3, outputCostPerMillion: 12, contextWindow: 128_000 },
  { id: "value", provider: "compatible", model: "value", capabilities: ["reasoning", "writing", "structured-output"], quality: 7, inputCostPerMillion: 0.5, outputCostPerMillion: 1.5, contextWindow: 64_000 }
];

describe("model routing, budgets and trace", () => {
  it("routes by capabilities and policy deterministically", () => {
    const router = new ModelPolicyRouter(profiles);
    assert.equal(router.route({ requiredCapabilities: ["reasoning"], preference: "economy" }).profile.id, "value");
    assert.equal(router.route({ requiredCapabilities: ["reasoning"], preference: "quality" }).profile.id, "smart");
    assert.throws(() => router.route({ requiredCapabilities: ["vision"] }), /No model satisfies/u);
  });

  it("enforces both node and project budgets", () => {
    const ledger = new BudgetLedger({ projectUsd: 1, defaultNodeUsd: 0.6 });
    ledger.record("project-1", "research", 0.5);
    assert.throws(() => ledger.record("project-1", "research", 0.2), (error) => error instanceof BudgetExceededError && error.scope === "node");
    ledger.record("project-1", "writer", 0.4);
    assert.throws(() => ledger.record("project-1", "qa", 0.2), (error) => error instanceof BudgetExceededError && error.scope === "project");
    assert.ok(Math.abs(ledger.snapshot("project-1").projectRemainingUsd - 0.1) < 1e-9);
  });

  it("records structured agent and tool traces", async () => {
    const traces: AgentCallTrace[] = [];
    const recorder = new AgentTraceRecorder({ write: async (trace) => { traces.push(trace); } });
    await recorder.record({
      projectId: "project-1", nodeId: "writer", agentId: "writer", agentVersion: "1.0.0", skillId: "script-writing", skillVersion: "1.0.0",
      promptVersion: "1", provider: "compatible", model: "value", startedAt: new Date().toISOString(), durationMs: 10,
      inputTokens: 100, outputTokens: 50, costUsd: 0.001, success: true, toolCalls: [{ toolId: "sources.get", durationMs: 2, success: true }]
    });
    assert.equal(traces[0].toolCalls[0].toolId, "sources.get");
  });
});
