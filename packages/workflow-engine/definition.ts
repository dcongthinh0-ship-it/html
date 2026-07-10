import { z } from "zod";
import { jsonObjectSchema, retryPolicySchema, taskNodeIdSchema } from "@hot-explainer/domain";

const semanticVersionPattern = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?(?:\+[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/u;

export const workflowNodeDefinitionSchema = z
  .object({
    taskNodeId: taskNodeIdSchema,
    taskType: z.string().min(1).max(256),
    taskVersion: z.string().min(1).max(100),
    dependencies: z.array(taskNodeIdSchema).default([]),
    input: jsonObjectSchema.default({}),
    idempotencyKey: z.string().min(1).max(512).optional(),
    retryPolicy: retryPolicySchema.default({}),
    timeoutMs: z.number().int().positive().optional(),
    locked: z.boolean().default(false)
  })
  .strict();

const workflowDefinitionBaseSchema = z
  .object({
    schemaVersion: z.literal("1"),
    workflowId: z.string().min(1).max(128).regex(/^[A-Za-z0-9][A-Za-z0-9._:-]*$/u),
    version: z.string().regex(semanticVersionPattern, "version must be semantic versioning"),
    description: z.string().min(1).max(2000).optional(),
    nodes: z.array(workflowNodeDefinitionSchema).min(1)
  })
  .strict();

export type WorkflowDefinitionIssueCode = "duplicate_node" | "duplicate_dependency" | "unknown_dependency" | "cycle" | "schema";

export interface WorkflowDefinitionIssue {
  code: WorkflowDefinitionIssueCode;
  message: string;
  nodeId?: string;
  dependencyId?: string;
  cycle?: string[];
}

function inspectDag(nodes: ReadonlyArray<z.output<typeof workflowNodeDefinitionSchema>>): WorkflowDefinitionIssue[] {
  const issues: WorkflowDefinitionIssue[] = [];
  const ids = new Set<string>();

  for (const node of nodes) {
    if (ids.has(node.taskNodeId)) {
      issues.push({ code: "duplicate_node", nodeId: node.taskNodeId, message: `Duplicate task node: ${node.taskNodeId}` });
    }
    ids.add(node.taskNodeId);

    const dependencies = new Set<string>();
    for (const dependency of node.dependencies) {
      if (dependencies.has(dependency)) {
        issues.push({
          code: "duplicate_dependency",
          nodeId: node.taskNodeId,
          dependencyId: dependency,
          message: `Task ${node.taskNodeId} declares dependency ${dependency} more than once`
        });
      }
      dependencies.add(dependency);
    }
  }

  if (issues.some((issue) => issue.code === "duplicate_node")) return issues;

  for (const node of nodes) {
    for (const dependency of node.dependencies) {
      if (!ids.has(dependency)) {
        issues.push({
          code: "unknown_dependency",
          nodeId: node.taskNodeId,
          dependencyId: dependency,
          message: `Task ${node.taskNodeId} depends on unknown task ${dependency}`
        });
      }
    }
  }

  if (issues.some((issue) => issue.code === "unknown_dependency")) return issues;

  const dependencies = new Map(nodes.map((node) => [node.taskNodeId as string, node.dependencies as readonly string[]]));
  const visiting = new Set<string>();
  const visited = new Set<string>();
  const stack: string[] = [];
  let foundCycle: string[] | undefined;

  const visit = (nodeId: string): void => {
    if (foundCycle !== undefined || visited.has(nodeId)) return;
    if (visiting.has(nodeId)) {
      const start = stack.indexOf(nodeId);
      foundCycle = [...stack.slice(start), nodeId];
      return;
    }
    visiting.add(nodeId);
    stack.push(nodeId);
    for (const dependency of dependencies.get(nodeId) ?? []) visit(dependency);
    stack.pop();
    visiting.delete(nodeId);
    visited.add(nodeId);
  };

  for (const node of nodes) visit(node.taskNodeId);
  if (foundCycle !== undefined) {
    issues.push({ code: "cycle", cycle: foundCycle, message: `Workflow contains a cycle: ${foundCycle.join(" -> ")}` });
  }
  return issues;
}

export const workflowDefinitionSchema = workflowDefinitionBaseSchema.superRefine((definition, context) => {
  for (const issue of inspectDag(definition.nodes)) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["nodes"],
      message: issue.message,
      params: { workflowIssue: issue }
    });
  }
});

export type WorkflowDefinition = z.output<typeof workflowDefinitionSchema>;
export type WorkflowDefinitionInput = z.input<typeof workflowDefinitionSchema>;
export type WorkflowNodeDefinition = z.output<typeof workflowNodeDefinitionSchema>;

export class WorkflowDefinitionError extends Error {
  readonly issues: WorkflowDefinitionIssue[];

  constructor(issues: WorkflowDefinitionIssue[]) {
    super(issues.map((issue) => issue.message).join("; "));
    this.name = "WorkflowDefinitionError";
    this.issues = issues;
  }
}

export function validateWorkflowDefinition(input: WorkflowDefinitionInput): WorkflowDefinition {
  const result = workflowDefinitionSchema.safeParse(input);
  if (result.success) return result.data;

  const issues = result.error.issues.map((issue): WorkflowDefinitionIssue => {
    const embedded = issue.code === z.ZodIssueCode.custom
      ? (issue.params?.workflowIssue as WorkflowDefinitionIssue | undefined)
      : undefined;
    return embedded ?? { code: "schema", message: `${issue.path.join(".") || "definition"}: ${issue.message}` };
  });
  throw new WorkflowDefinitionError(issues);
}

export function compareSemanticVersions(left: string, right: string): number {
  const parse = (version: string) => {
    const match = semanticVersionPattern.exec(version);
    if (match === null) throw new Error(`Invalid semantic version: ${version}`);
    return {
      numbers: [Number(match[1]), Number(match[2]), Number(match[3])],
      prerelease: match[4]?.split(".")
    };
  };
  const a = parse(left);
  const b = parse(right);
  for (let index = 0; index < 3; index += 1) {
    const difference = a.numbers[index]! - b.numbers[index]!;
    if (difference !== 0) return difference;
  }
  if (a.prerelease === undefined && b.prerelease !== undefined) return 1;
  if (a.prerelease !== undefined && b.prerelease === undefined) return -1;
  if (a.prerelease === undefined || b.prerelease === undefined) return 0;
  const length = Math.max(a.prerelease.length, b.prerelease.length);
  for (let index = 0; index < length; index += 1) {
    const av = a.prerelease[index];
    const bv = b.prerelease[index];
    if (av === undefined) return -1;
    if (bv === undefined) return 1;
    if (av === bv) continue;
    const an = /^\d+$/u.test(av) ? Number(av) : undefined;
    const bn = /^\d+$/u.test(bv) ? Number(bv) : undefined;
    if (an !== undefined && bn !== undefined) return an - bn;
    if (an !== undefined) return -1;
    if (bn !== undefined) return 1;
    return av.localeCompare(bv, "en");
  }
  return 0;
}
