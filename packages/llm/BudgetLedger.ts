export interface BudgetLimits {
  projectUsd: number;
  defaultNodeUsd: number;
  nodeUsd?: Readonly<Record<string, number>>;
}

export interface BudgetSnapshot {
  projectId: string;
  projectSpentUsd: number;
  projectRemainingUsd: number;
  nodes: Record<string, { spentUsd: number; remainingUsd: number }>;
}

export class BudgetExceededError extends Error {
  constructor(readonly scope: "project" | "node", readonly limitUsd: number, readonly attemptedTotalUsd: number) {
    super(`${scope} LLM budget exceeded (${attemptedTotalUsd.toFixed(6)} > ${limitUsd.toFixed(6)} USD)`);
    this.name = "BudgetExceededError";
  }
}

export class BudgetLedger {
  private readonly projectSpend = new Map<string, number>();
  private readonly nodeSpend = new Map<string, number>();

  constructor(private readonly limits: BudgetLimits) {
    if (limits.projectUsd < 0 || limits.defaultNodeUsd < 0) throw new RangeError("Budget limits cannot be negative");
  }

  assertCanSpend(projectId: string, nodeId: string, estimatedCostUsd: number) {
    if (!Number.isFinite(estimatedCostUsd) || estimatedCostUsd < 0) throw new RangeError("estimatedCostUsd must be non-negative");
    const projectTotal = (this.projectSpend.get(projectId) ?? 0) + estimatedCostUsd;
    if (projectTotal > this.limits.projectUsd) throw new BudgetExceededError("project", this.limits.projectUsd, projectTotal);
    const key = this.nodeKey(projectId, nodeId);
    const nodeLimit = this.limits.nodeUsd?.[nodeId] ?? this.limits.defaultNodeUsd;
    const nodeTotal = (this.nodeSpend.get(key) ?? 0) + estimatedCostUsd;
    if (nodeTotal > nodeLimit) throw new BudgetExceededError("node", nodeLimit, nodeTotal);
  }

  record(projectId: string, nodeId: string, actualCostUsd: number) {
    this.assertCanSpend(projectId, nodeId, actualCostUsd);
    this.projectSpend.set(projectId, (this.projectSpend.get(projectId) ?? 0) + actualCostUsd);
    const key = this.nodeKey(projectId, nodeId);
    this.nodeSpend.set(key, (this.nodeSpend.get(key) ?? 0) + actualCostUsd);
  }

  snapshot(projectId: string): BudgetSnapshot {
    const projectSpentUsd = this.projectSpend.get(projectId) ?? 0;
    const nodes: BudgetSnapshot["nodes"] = {};
    for (const [key, spentUsd] of this.nodeSpend) {
      const [storedProjectId, ...nodeParts] = key.split("::");
      if (storedProjectId !== projectId) continue;
      const nodeId = nodeParts.join("::");
      const limit = this.limits.nodeUsd?.[nodeId] ?? this.limits.defaultNodeUsd;
      nodes[nodeId] = { spentUsd, remainingUsd: Math.max(0, limit - spentUsd) };
    }
    return {
      projectId,
      projectSpentUsd,
      projectRemainingUsd: Math.max(0, this.limits.projectUsd - projectSpentUsd),
      nodes
    };
  }

  private nodeKey(projectId: string, nodeId: string) {
    return `${projectId}::${nodeId}`;
  }
}
