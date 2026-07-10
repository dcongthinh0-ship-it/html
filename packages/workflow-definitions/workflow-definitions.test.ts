import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { CATALOG_AGENT_IDS } from "@hot-explainer/agent-catalog";
import { validateWorkflowDefinition } from "@hot-explainer/workflow-engine";
import {
  DEFAULT_INSIGHT_DEBATE_POLICY,
  DEFAULT_LANDSCAPE_AGENT_NODE_IDS,
  DEFAULT_LANDSCAPE_TOOL_NODE_IDS,
  DEFAULT_QA_REWORK_POLICIES,
  DEFAULT_SCRIPT_REVIEW_LOOP_POLICY,
  assertDefaultWorkflowCoversCatalog,
  createDefaultLandscapeWorkflowDefinition,
  insightDebatePolicySchema,
  qaTargetedReworkDecisionSchema,
  qaTargetedReworkPoliciesSchema,
  scriptReviewLoopPolicySchema
} from "./index";

function nodeMap() {
  const definition = createDefaultLandscapeWorkflowDefinition();
  return {
    definition,
    nodes: new Map(definition.nodes.map((node) => [node.taskNodeId as string, node]))
  };
}

describe("default landscape workflow", () => {
  test("is a valid DAG and maps every catalog agent exactly once", () => {
    const definition = createDefaultLandscapeWorkflowDefinition();
    assert.doesNotThrow(() => validateWorkflowDefinition(definition));
    assert.doesNotThrow(assertDefaultWorkflowCoversCatalog);

    const agentIds = definition.nodes
      .filter((node) => node.taskType === "agent.execute")
      .map((node) => (node.input.executor as { agentId: string }).agentId);
    assert.equal(agentIds.length, CATALOG_AGENT_IDS.length);
    assert.deepEqual([...agentIds].sort(), [...CATALOG_AGENT_IDS].sort());
  });

  test("starts all four research perspectives in parallel after Director", () => {
    const { nodes } = nodeMap();
    const root = DEFAULT_LANDSCAPE_AGENT_NODE_IDS.director;
    for (const nodeId of [
      DEFAULT_LANDSCAPE_AGENT_NODE_IDS.scout,
      DEFAULT_LANDSCAPE_AGENT_NODE_IDS.researcher,
      DEFAULT_LANDSCAPE_AGENT_NODE_IDS["fact-checker"],
      DEFAULT_LANDSCAPE_AGENT_NODE_IDS.audience
    ]) {
      assert.deepEqual(nodes.get(nodeId)?.dependencies, [root]);
    }
    assert.deepEqual(nodes.get(DEFAULT_LANDSCAPE_AGENT_NODE_IDS.strategist)?.dependencies, [
      DEFAULT_LANDSCAPE_AGENT_NODE_IDS.scout,
      DEFAULT_LANDSCAPE_AGENT_NODE_IDS.researcher,
      DEFAULT_LANDSCAPE_AGENT_NODE_IDS["fact-checker"],
      DEFAULT_LANDSCAPE_AGENT_NODE_IDS.audience
    ]);
  });

  test("gates production on the bounded Writer to ScriptCritic review policy", () => {
    const { nodes } = nodeMap();
    const critic = nodes.get(DEFAULT_LANDSCAPE_AGENT_NODE_IDS["script-critic"]);
    const visual = nodes.get(DEFAULT_LANDSCAPE_AGENT_NODE_IDS["visual-director"]);

    assert.deepEqual(critic?.dependencies, [DEFAULT_LANDSCAPE_AGENT_NODE_IDS.writer]);
    assert.ok(visual?.dependencies.map(String).includes(DEFAULT_LANDSCAPE_AGENT_NODE_IDS["script-critic"]));
    assert.equal(
      scriptReviewLoopPolicySchema.parse(critic?.input.reviewLoopPolicy).maxAttempts,
      3
    );
  });

  test("keeps deterministic media operations under tool/code authority", () => {
    const { nodes } = nodeMap();
    for (const nodeId of DEFAULT_LANDSCAPE_TOOL_NODE_IDS) {
      const node = nodes.get(nodeId);
      assert.equal(node?.taskType, "tool.execute");
      assert.deepEqual((node?.input.executor as Record<string, unknown>), {
        kind: "tool",
        toolId: (node?.input.executor as Record<string, unknown>).toolId,
        deterministic: true,
        decisionAuthority: "none"
      });
      assert.ok((node?.timeoutMs ?? 0) > 0);
    }
  });

  test("requires QA to see facts, script, visual, audio, and rendered media", () => {
    const { nodes } = nodeMap();
    const qa = nodes.get(DEFAULT_LANDSCAPE_AGENT_NODE_IDS["qa-director"]);
    assert.ok(qa);
    for (const dependency of [
      DEFAULT_LANDSCAPE_AGENT_NODE_IDS["fact-checker"],
      DEFAULT_LANDSCAPE_AGENT_NODE_IDS["script-critic"],
      DEFAULT_LANDSCAPE_AGENT_NODE_IDS["asset-planner"],
      DEFAULT_LANDSCAPE_AGENT_NODE_IDS["voice-director"],
      "media.asset-materialize",
      "media.subtitle-align",
      "media.render-inspect"
    ]) {
      assert.ok(qa.dependencies.map(String).includes(dependency), `QA is missing ${dependency}`);
    }
  });
});

describe("bounded loop and targeted rework contracts", () => {
  test("gives every loop an explicit attempt ceiling, budget, and timeout", () => {
    const loops = [
      scriptReviewLoopPolicySchema.parse(DEFAULT_SCRIPT_REVIEW_LOOP_POLICY),
      insightDebatePolicySchema.parse(DEFAULT_INSIGHT_DEBATE_POLICY),
      ...Object.values(qaTargetedReworkPoliciesSchema.parse(DEFAULT_QA_REWORK_POLICIES))
    ];
    for (const loop of loops) {
      assert.ok(loop.maxAttempts >= 1 && loop.maxAttempts <= 10);
      assert.ok(loop.timeoutMs > 0);
      assert.ok(loop.budget.maxModelCalls + loop.budget.maxToolCalls > 0);
      assert.ok(loop.budget.maxCostUsd > 0);
    }
  });

  test("accepts targeted QA rework and rejects contradictory approvals", () => {
    const decision = qaTargetedReworkDecisionSchema.parse({
      releaseDecision: "rework",
      reason: "配音响度正常，但第二镜头字幕越过安全区。",
      rework: [{
        stage: "visual",
        targetNodeIds: DEFAULT_QA_REWORK_POLICIES.visual.targetNodeIds,
        issueIds: ["subtitle-safe-area-2"],
        instructions: ["只重排第二镜头字幕与画面安全区。"],
        priority: "high"
      }],
      checksPassed: ["facts", "script", "audio", "render-container"],
      checksFailed: ["subtitle-safe-area"]
    });
    assert.equal(decision.rework[0]?.stage, "visual");

    assert.throws(() => qaTargetedReworkDecisionSchema.parse({
      ...decision,
      releaseDecision: "approve"
    }));
  });
});
