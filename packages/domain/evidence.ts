import { z } from "zod";
import {
  assetIdSchema,
  evidenceIdSchema,
  jsonObjectSchema,
  projectIdSchema,
  timestampSchema
} from "./identifiers";

const wholeAssetLocatorSchema = z.object({ type: z.literal("asset") }).strict();

const timeRangeLocatorSchema = z
  .object({
    type: z.literal("timeRange"),
    startMs: z.number().int().nonnegative(),
    endMs: z.number().int().positive()
  })
  .strict();

const pageLocatorSchema = z
  .object({
    type: z.literal("page"),
    page: z.number().int().positive(),
    endPage: z.number().int().positive().optional()
  })
  .strict();

const textRangeLocatorSchema = z
  .object({
    type: z.literal("textRange"),
    start: z.number().int().nonnegative(),
    end: z.number().int().positive()
  })
  .strict();

const urlLocatorSchema = z
  .object({
    type: z.literal("url"),
    url: z.string().url(),
    fragment: z.string().min(1).max(2048).optional()
  })
  .strict();

export const evidenceLocatorSchema = z
  .discriminatedUnion("type", [
    wholeAssetLocatorSchema,
    timeRangeLocatorSchema,
    pageLocatorSchema,
    textRangeLocatorSchema,
    urlLocatorSchema
  ])
  .superRefine((locator, context) => {
    if (locator.type === "timeRange" && locator.endMs <= locator.startMs) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["endMs"],
        message: "endMs must be greater than startMs"
      });
    }

    if (locator.type === "page" && locator.endPage !== undefined && locator.endPage < locator.page) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["endPage"],
        message: "endPage cannot be earlier than page"
      });
    }

    if (locator.type === "textRange" && locator.end <= locator.start) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["end"],
        message: "end must be greater than start"
      });
    }
  });

export type EvidenceLocator = z.infer<typeof evidenceLocatorSchema>;

export const EVIDENCE_VERDICTS = ["unverified", "supported", "contradicted", "inconclusive"] as const;
export const evidenceVerdictSchema = z.enum(EVIDENCE_VERDICTS);
export type EvidenceVerdict = z.infer<typeof evidenceVerdictSchema>;

export const evidenceRefSchema = z
  .object({
    evidenceId: evidenceIdSchema,
    projectId: projectIdSchema,
    sourceAssetId: assetIdSchema,
    locator: evidenceLocatorSchema,
    createdAt: timestampSchema,
    claim: z.string().trim().min(1).max(5000).optional(),
    excerpt: z.string().trim().min(1).max(10000).optional(),
    confidence: z.number().min(0).max(1).optional(),
    verdict: evidenceVerdictSchema.default("unverified"),
    metadata: jsonObjectSchema.optional()
  })
  .strict();

export type EvidenceRef = z.infer<typeof evidenceRefSchema>;
