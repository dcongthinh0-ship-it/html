import { z } from "zod";
import { isAfterOrEqual, projectIdSchema, timestampSchema } from "./identifiers";

export const projectIdentitySchema = z
  .object({
    projectId: projectIdSchema,
    name: z.string().trim().min(1).max(200),
    schemaVersion: z.number().int().positive().default(1),
    createdAt: timestampSchema,
    updatedAt: timestampSchema
  })
  .strict()
  .superRefine((project, context) => {
    if (!isAfterOrEqual(project.createdAt, project.updatedAt)) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["updatedAt"],
        message: "updatedAt cannot be earlier than createdAt"
      });
    }
  });

/** Stable identity and lifecycle metadata; feature-specific project data lives elsewhere. */
export type ProjectIdentity = z.infer<typeof projectIdentitySchema>;
