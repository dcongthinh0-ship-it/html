import { z } from "zod";

const nonBlankTextSchema = z.string().trim().min(1);

export const scriptSentenceSchema = z.object({
  sentenceId: nonBlankTextSchema,
  order: z.number().int().nonnegative(),
  text: nonBlankTextSchema,
  estimatedDurationSeconds: z.number().positive().max(30),
  keyPhrases: z.array(nonBlankTextSchema).default([])
}).strict();

export const beatPurposeSchema = z.enum([
  "hook",
  "context",
  "evidence",
  "comparison",
  "timeline",
  "process",
  "demonstration",
  "quote",
  "takeaway"
]);

export const scriptBeatSchema = z.object({
  beatId: nonBlankTextSchema,
  order: z.number().int().nonnegative(),
  sentenceIds: z.array(nonBlankTextSchema).min(1),
  startSeconds: z.number().nonnegative(),
  endSeconds: z.number().positive(),
  narration: nonBlankTextSchema,
  purpose: beatPurposeSchema,
  onScreenText: z.array(nonBlankTextSchema).max(8).default([]),
  visualIntent: nonBlankTextSchema.optional()
}).strict().superRefine((beat, context) => {
  if (beat.endSeconds <= beat.startSeconds) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["endSeconds"],
      message: "Beat endSeconds must be greater than startSeconds."
    });
  }
});

export const scriptBeatPlanSchema = z.object({
  sentences: z.array(scriptSentenceSchema).min(1),
  beats: z.array(scriptBeatSchema).min(1),
  totalDurationSeconds: z.number().positive()
}).strict().superRefine((plan, context) => {
  const sentenceIds = new Set(plan.sentences.map((sentence) => sentence.sentenceId));
  const beatIds = new Set<string>();
  let previousEnd = 0;

  for (const [index, beat] of plan.beats.entries()) {
    if (beatIds.has(beat.beatId)) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["beats", index, "beatId"],
        message: `Duplicate beat id: ${beat.beatId}`
      });
    }
    beatIds.add(beat.beatId);

    for (const sentenceId of beat.sentenceIds) {
      if (!sentenceIds.has(sentenceId)) {
        context.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["beats", index, "sentenceIds"],
          message: `Unknown sentence id: ${sentenceId}`
        });
      }
    }

    if (index > 0 && beat.startSeconds < previousEnd) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["beats", index, "startSeconds"],
        message: "Beats must not overlap."
      });
    }
    previousEnd = beat.endSeconds;
  }

  const lastEnd = plan.beats.at(-1)?.endSeconds ?? 0;
  if (plan.totalDurationSeconds < lastEnd) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["totalDurationSeconds"],
      message: "Total duration cannot end before the last beat."
    });
  }
});

export const sceneInstanceSchema = z.object({
  sceneId: nonBlankTextSchema,
  props: z.record(z.unknown())
}).strict();

export const visualShotSchema = z.object({
  shotId: nonBlankTextSchema,
  beatId: nonBlankTextSchema,
  sceneId: nonBlankTextSchema,
  startSeconds: z.number().nonnegative(),
  endSeconds: z.number().positive(),
  props: z.record(z.unknown()),
  transition: z.enum(["cut", "fade", "slide", "scale"]).default("cut"),
  rationale: nonBlankTextSchema.optional()
}).strict().superRefine((shot, context) => {
  if (shot.endSeconds <= shot.startSeconds) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["endSeconds"],
      message: "Shot endSeconds must be greater than startSeconds."
    });
  }
});

export const visualScenePlanSchema = z.object({
  shots: z.array(visualShotSchema).min(1),
  totalDurationSeconds: z.number().positive()
}).strict().superRefine((plan, context) => {
  const ids = new Set<string>();
  let previousEnd = 0;

  for (const [index, shot] of plan.shots.entries()) {
    if (ids.has(shot.shotId)) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["shots", index, "shotId"],
        message: `Duplicate shot id: ${shot.shotId}`
      });
    }
    ids.add(shot.shotId);

    if (index > 0 && shot.startSeconds < previousEnd) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["shots", index, "startSeconds"],
        message: "Shots must not overlap."
      });
    }
    previousEnd = shot.endSeconds;
  }

  const lastEnd = plan.shots.at(-1)?.endSeconds ?? 0;
  if (plan.totalDurationSeconds < lastEnd) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["totalDurationSeconds"],
      message: "Total duration cannot end before the last shot."
    });
  }
});

export type ScriptSentence = z.infer<typeof scriptSentenceSchema>;
export type BeatPurpose = z.infer<typeof beatPurposeSchema>;
export type ScriptBeat = z.infer<typeof scriptBeatSchema>;
export type ScriptBeatPlan = z.infer<typeof scriptBeatPlanSchema>;
export type SceneInstance = z.infer<typeof sceneInstanceSchema>;
export type VisualShot = z.infer<typeof visualShotSchema>;
export type VisualScenePlan = z.infer<typeof visualScenePlanSchema>;
