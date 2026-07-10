import { z } from "zod";

export const workflowBudgetSchema = z
  .object({
    maxInputTokens: z.number().int().nonnegative(),
    maxOutputTokens: z.number().int().nonnegative(),
    maxModelCalls: z.number().int().nonnegative(),
    maxToolCalls: z.number().int().nonnegative(),
    maxCostUsd: z.number().nonnegative()
  })
  .strict();

export type WorkflowBudget = z.infer<typeof workflowBudgetSchema>;

const boundedLoopBaseSchema = z
  .object({
    maxAttempts: z.number().int().min(1).max(10),
    timeoutMs: z.number().int().positive(),
    budget: workflowBudgetSchema
  })
  .strict();

export const scriptReviewLoopPolicySchema = boundedLoopBaseSchema
  .extend({
    kind: z.literal("producer-review"),
    producerNodeId: z.literal("script.write"),
    reviewerNodeId: z.literal("script.critic"),
    passField: z.literal("passed"),
    passValue: z.literal(true),
    onExhaustion: z.enum(["pause-for-human", "fail-workflow"])
  })
  .strict();

export type ScriptReviewLoopPolicy = z.infer<typeof scriptReviewLoopPolicySchema>;

export const insightDebatePolicySchema = boundedLoopBaseSchema
  .extend({
    kind: z.literal("bounded-debate"),
    proposerNodeId: z.literal("insight.strategy"),
    challengerNodeId: z.literal("insight.counterpoint"),
    acceptanceField: z.literal("robustnessScore"),
    minimumAcceptanceScore: z.number().min(0).max(100),
    onExhaustion: z.enum(["continue-with-caveats", "pause-for-human"])
  })
  .strict();

export type InsightDebatePolicy = z.infer<typeof insightDebatePolicySchema>;

export const qaReworkStageSchema = z.enum(["facts", "script", "visual", "audio", "render"]);
export type QaReworkStage = z.infer<typeof qaReworkStageSchema>;

export const qaStageReworkPolicySchema = boundedLoopBaseSchema
  .extend({
    stage: qaReworkStageSchema,
    targetNodeIds: z.array(z.string().min(1)).min(1),
    onExhaustion: z.enum(["pause-for-human", "reject-release"])
  })
  .strict();

export type QaStageReworkPolicy = z.infer<typeof qaStageReworkPolicySchema>;

export const qaTargetedReworkPoliciesSchema = z
  .object({
    facts: qaStageReworkPolicySchema,
    script: qaStageReworkPolicySchema,
    visual: qaStageReworkPolicySchema,
    audio: qaStageReworkPolicySchema,
    render: qaStageReworkPolicySchema
  })
  .strict()
  .superRefine((policies, context) => {
    for (const stage of qaReworkStageSchema.options) {
      if (policies[stage].stage !== stage) {
        context.addIssue({
          code: z.ZodIssueCode.custom,
          path: [stage, "stage"],
          message: `Policy key ${stage} must declare the same stage`
        });
      }
    }
  });

export type QaTargetedReworkPolicies = z.infer<typeof qaTargetedReworkPoliciesSchema>;

export const qaTargetedReworkDecisionSchema = z
  .object({
    releaseDecision: z.enum(["approve", "rework", "reject"]),
    reason: z.string().min(1),
    rework: z.array(
      z
        .object({
          stage: qaReworkStageSchema,
          targetNodeIds: z.array(z.string().min(1)).min(1),
          issueIds: z.array(z.string().min(1)).min(1),
          instructions: z.array(z.string().min(1)).min(1),
          priority: z.enum(["normal", "high", "blocking"])
        })
        .strict()
    ),
    checksPassed: z.array(z.string().min(1)),
    checksFailed: z.array(z.string().min(1))
  })
  .strict()
  .superRefine((decision, context) => {
    if (decision.releaseDecision === "approve" && decision.rework.length > 0) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["rework"],
        message: "An approved release cannot request rework"
      });
    }
    if (decision.releaseDecision === "rework" && decision.rework.length === 0) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["rework"],
        message: "A rework decision must name at least one targeted stage"
      });
    }
  });

export type QaTargetedReworkDecision = z.infer<typeof qaTargetedReworkDecisionSchema>;

export const DEFAULT_SCRIPT_REVIEW_LOOP_POLICY: ScriptReviewLoopPolicy = scriptReviewLoopPolicySchema.parse({
  kind: "producer-review",
  producerNodeId: "script.write",
  reviewerNodeId: "script.critic",
  passField: "passed",
  passValue: true,
  maxAttempts: 3,
  timeoutMs: 420_000,
  budget: {
    maxInputTokens: 60_000,
    maxOutputTokens: 24_000,
    maxModelCalls: 9,
    maxToolCalls: 6,
    maxCostUsd: 1.2
  },
  onExhaustion: "pause-for-human"
});

export const DEFAULT_INSIGHT_DEBATE_POLICY: InsightDebatePolicy = insightDebatePolicySchema.parse({
  kind: "bounded-debate",
  proposerNodeId: "insight.strategy",
  challengerNodeId: "insight.counterpoint",
  acceptanceField: "robustnessScore",
  minimumAcceptanceScore: 75,
  maxAttempts: 2,
  timeoutMs: 240_000,
  budget: {
    maxInputTokens: 44_000,
    maxOutputTokens: 16_000,
    maxModelCalls: 8,
    maxToolCalls: 4,
    maxCostUsd: 0.8
  },
  onExhaustion: "continue-with-caveats"
});

export const DEFAULT_QA_REWORK_POLICIES: QaTargetedReworkPolicies = qaTargetedReworkPoliciesSchema.parse({
  facts: {
    stage: "facts",
    targetNodeIds: ["research.fact-check"],
    maxAttempts: 2,
    timeoutMs: 300_000,
    budget: { maxInputTokens: 36_000, maxOutputTokens: 10_000, maxModelCalls: 6, maxToolCalls: 40, maxCostUsd: 0.65 },
    onExhaustion: "pause-for-human"
  },
  script: {
    stage: "script",
    targetNodeIds: ["script.write", "script.critic"],
    maxAttempts: 2,
    timeoutMs: 420_000,
    budget: { maxInputTokens: 56_000, maxOutputTokens: 24_000, maxModelCalls: 8, maxToolCalls: 4, maxCostUsd: 1.1 },
    onExhaustion: "pause-for-human"
  },
  visual: {
    stage: "visual",
    targetNodeIds: ["visual.direction", "visual.storyboard", "visual.asset-plan", "media.asset-materialize"],
    maxAttempts: 2,
    timeoutMs: 600_000,
    budget: { maxInputTokens: 48_000, maxOutputTokens: 20_000, maxModelCalls: 9, maxToolCalls: 80, maxCostUsd: 1.5 },
    onExhaustion: "pause-for-human"
  },
  audio: {
    stage: "audio",
    targetNodeIds: ["audio.voice-direction", "media.voice-synthesize", "media.subtitle-align"],
    maxAttempts: 2,
    timeoutMs: 480_000,
    budget: { maxInputTokens: 20_000, maxOutputTokens: 8_000, maxModelCalls: 4, maxToolCalls: 60, maxCostUsd: 1.2 },
    onExhaustion: "pause-for-human"
  },
  render: {
    stage: "render",
    targetNodeIds: ["media.render-compose", "media.render-inspect"],
    maxAttempts: 2,
    timeoutMs: 1_200_000,
    budget: { maxInputTokens: 8_000, maxOutputTokens: 4_000, maxModelCalls: 2, maxToolCalls: 30, maxCostUsd: 0.8 },
    onExhaustion: "reject-release"
  }
});

export function getQaReworkPolicy(stage: QaReworkStage): QaStageReworkPolicy {
  return DEFAULT_QA_REWORK_POLICIES[stage];
}
