import { z } from "zod";

const nonBlankTextSchema = z.string().trim().min(1);

export const narrativeEvidenceSchema = z.object({
  sourceId: nonBlankTextSchema,
  claim: nonBlankTextSchema.max(280),
  excerpt: nonBlankTextSchema.max(420).optional()
}).strict();

export const narrativeVisualLayoutSchema = z.enum([
  "title",
  "quote",
  "comparison",
  "timeline",
  "flow",
  "data",
  "checklist",
  "conclusion"
]);

export const narrativeMotionSchema = z.enum(["reveal", "compare", "sequence", "highlight", "none"]);

export const narrativeVisualIntentSchema = z.object({
  layout: narrativeVisualLayoutSchema,
  description: nonBlankTextSchema.max(280),
  emphasis: z.array(nonBlankTextSchema.max(64)).max(5),
  motion: narrativeMotionSchema
}).strict();

export const narrationBeatSchema = z.object({
  id: z.string().regex(/^beat-\d{3,}$/u, "Narration beat id must be stable, e.g. beat-001."),
  order: z.number().int().nonnegative(),
  narration: nonBlankTextSchema.max(800),
  sourceIds: z.array(nonBlankTextSchema).max(8),
  evidence: z.array(narrativeEvidenceSchema).max(8),
  onScreenText: z.array(nonBlankTextSchema.max(80)).min(1).max(4),
  visualIntent: narrativeVisualIntentSchema,
  estimatedDurationSeconds: z.number().finite().min(2).max(12)
}).strict().superRefine((beat, context) => {
  const sourceIds = new Set(beat.sourceIds);
  if (sourceIds.size !== beat.sourceIds.length) {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ["sourceIds"], message: "A beat cannot list the same source more than once." });
  }
  for (const [index, evidence] of beat.evidence.entries()) {
    if (!sourceIds.has(evidence.sourceId)) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["evidence", index, "sourceId"],
        message: "Every evidence item must be declared in sourceIds."
      });
    }
  }
});

export const narrativePublicationSchema = z.object({
  status: z.enum(["ready", "blocked"]),
  reasons: z.array(nonBlankTextSchema.max(240)).max(16)
}).strict().superRefine((publication, context) => {
  if (publication.status === "ready" && publication.reasons.length) {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ["reasons"], message: "A ready timeline cannot have blocking reasons." });
  }
  if (publication.status === "blocked" && !publication.reasons.length) {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ["reasons"], message: "A blocked timeline needs an explanation." });
  }
});

export const narrativeTimelineSchema = z.object({
  schemaVersion: z.literal("1.0"),
  mode: z.enum(["llm", "offline"]),
  publication: narrativePublicationSchema,
  title: nonBlankTextSchema.max(120),
  hook: nonBlankTextSchema.max(180),
  targetDurationSeconds: z.number().finite().positive(),
  estimatedDurationSeconds: z.number().finite().positive(),
  beats: z.array(narrationBeatSchema).min(1).max(160),
  fullScript: nonBlankTextSchema.max(80_000)
}).strict().superRefine((timeline, context) => {
  const ids = new Set<string>();
  const total = timeline.beats.reduce((sum, beat) => sum + beat.estimatedDurationSeconds, 0);
  for (const [index, beat] of timeline.beats.entries()) {
    if (ids.has(beat.id)) {
      context.addIssue({ code: z.ZodIssueCode.custom, path: ["beats", index, "id"], message: `Duplicate beat id: ${beat.id}` });
    }
    ids.add(beat.id);
    if (beat.order !== index) {
      context.addIssue({ code: z.ZodIssueCode.custom, path: ["beats", index, "order"], message: "Beat orders must be consecutive and zero-based." });
    }
  }
  if (Math.abs(total - timeline.estimatedDurationSeconds) > 0.05) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["estimatedDurationSeconds"],
      message: "Timeline duration must equal the sum of all beat durations."
    });
  }
  if (timeline.mode === "offline" && timeline.publication.status !== "blocked") {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ["publication", "status"], message: "Offline drafts must be blocked from publication." });
  }
  if (timeline.publication.status === "ready") {
    for (const [index, beat] of timeline.beats.entries()) {
      if (!beat.sourceIds.length || !beat.evidence.length) {
        context.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["beats", index],
          message: "Every publishable beat needs at least one source and evidence item."
        });
      }
    }
  }
});
