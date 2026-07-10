import { projectIdSchema } from "@hot-explainer/domain";
import { z } from "zod";

export const finalQACategorySchema = z.enum([
  "audio",
  "visual",
  "render",
  "subtitle",
  "facts",
  "script"
]);

export type FinalQACategory = z.infer<typeof finalQACategorySchema>;

export const finalQAFindingSchema = z
  .object({
    id: z.string().trim().min(1).max(128),
    category: finalQACategorySchema,
    severity: z.enum(["blocker", "major", "minor"]),
    message: z.string().trim().min(1).max(2000),
    target: z
      .object({
        type: z.enum(["project", "scene", "asset", "subtitle", "claim", "scriptSection"]),
        id: z.string().trim().min(1).max(256)
      })
      .strict(),
    suggestedAction: z.string().trim().min(1).max(2000)
  })
  .strict();

export type FinalQAFinding = z.infer<typeof finalQAFindingSchema>;

export const reworkDecisionSchema = z
  .object({
    category: finalQACategorySchema,
    ownerAgentId: z.enum([
      "voice-director",
      "visual-director",
      "render-executor",
      "subtitle-aligner",
      "fact-checker",
      "writer"
    ]),
    priority: z.enum(["blocker", "major", "minor"]),
    targetIds: z.array(z.string().min(1)).min(1),
    findingIds: z.array(z.string().min(1)).min(1),
    reason: z.string().min(1),
    action: z.string().min(1)
  })
  .strict();

export type ReworkDecision = z.infer<typeof reworkDecisionSchema>;

export const finalQAReportSchema = z
  .object({
    projectId: projectIdSchema,
    renderId: z.string().trim().min(1).max(128),
    status: z.enum(["approved", "rework_required"]),
    score: z.number().min(0).max(1),
    findings: z.array(finalQAFindingSchema),
    reworkDecisions: z.array(reworkDecisionSchema)
  })
  .strict()
  .superRefine((report, context) => {
    if (report.findings.length > 0 && report.reworkDecisions.length === 0) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["reworkDecisions"],
        message: "Every failed QA report must include targeted rework"
      });
    }
    if (report.status === "approved" && report.findings.length > 0) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["status"],
        message: "A report with findings cannot be approved"
      });
    }
  });

export type FinalQAReport = z.infer<typeof finalQAReportSchema>;

const ownerByCategory = {
  audio: "voice-director",
  visual: "visual-director",
  render: "render-executor",
  subtitle: "subtitle-aligner",
  facts: "fact-checker",
  script: "writer"
} as const;

const severityRank = { minor: 1, major: 2, blocker: 3 } as const;
const scorePenalty = { minor: 0.05, major: 0.2, blocker: 0.45 } as const;

export function buildFinalQAReport(input: {
  projectId: string;
  renderId: string;
  findings: readonly FinalQAFinding[];
}): FinalQAReport {
  const findings = z.array(finalQAFindingSchema).parse(input.findings);
  const categories: FinalQACategory[] = [];
  for (const finding of findings) {
    if (!categories.includes(finding.category)) categories.push(finding.category);
  }

  const reworkDecisions = categories.map((category) => {
    const grouped = findings.filter((finding) => finding.category === category);
    const priority = grouped.reduce<FinalQAFinding["severity"]>(
      (highest, finding) => severityRank[finding.severity] > severityRank[highest] ? finding.severity : highest,
      "minor"
    );
    return reworkDecisionSchema.parse({
      category,
      ownerAgentId: ownerByCategory[category],
      priority,
      targetIds: [...new Set(grouped.map((finding) => finding.target.id))],
      findingIds: grouped.map((finding) => finding.id),
      reason: grouped.map((finding) => finding.message).join("；"),
      action: grouped.map((finding) => finding.suggestedAction).join("；")
    });
  });

  const score = Math.max(
    0,
    1 - findings.reduce((total, finding) => total + scorePenalty[finding.severity], 0)
  );

  return finalQAReportSchema.parse({
    projectId: input.projectId,
    renderId: input.renderId,
    status: findings.length === 0 ? "approved" : "rework_required",
    score,
    findings,
    reworkDecisions
  });
}
