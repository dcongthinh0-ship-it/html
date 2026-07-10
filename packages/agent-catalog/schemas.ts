import { z } from "zod";

export const sourceCandidateSchema = z.object({
  id: z.string().min(1),
  platform: z.string().min(1),
  url: z.string().url(),
  title: z.string().min(1),
  author: z.string().optional(),
  excerpt: z.string().optional(),
  score: z.number().min(0).max(1)
});

export const evidenceItemSchema = z.object({
  claim: z.string().min(1),
  sourceId: z.string().optional(),
  quote: z.string().optional(),
  confidence: z.number().min(0).max(1)
});

export const directorInputSchema = z.object({
  projectId: z.string().min(1),
  goal: z.string().min(1),
  constraints: z.array(z.string().min(1)).default([]),
  availableArtifacts: z.array(z.string().min(1)).default([])
});
export const directorOutputSchema = z.object({
  status: z.enum(["ready", "needs_input", "blocked"]),
  plan: z.array(z.object({
    nodeId: z.string().min(1),
    agentId: z.string().min(1),
    objective: z.string().min(1),
    dependsOn: z.array(z.string().min(1))
  })),
  risks: z.array(z.string().min(1)),
  nextAction: z.string().min(1)
});

export const scoutInputSchema = z.object({
  query: z.string().min(1),
  platforms: z.array(z.string().min(1)).min(1),
  limitPerPlatform: z.number().int().min(1).max(50).default(10),
  language: z.string().default("zh-CN")
});
export const scoutOutputSchema = z.object({
  candidates: z.array(sourceCandidateSchema),
  searchedPlatforms: z.array(z.string().min(1)),
  diagnostics: z.array(z.object({
    platform: z.string().min(1),
    status: z.enum(["ok", "empty", "unavailable"]),
    message: z.string().min(1)
  })),
  needsProvider: z.boolean()
});

export const researcherInputSchema = z.object({
  topic: z.string().min(1),
  candidates: z.array(sourceCandidateSchema),
  questions: z.array(z.string().min(1)).default([])
});
export const researcherOutputSchema = z.object({
  summary: z.string().min(1),
  findings: z.array(z.string().min(1)),
  evidence: z.array(evidenceItemSchema),
  openQuestions: z.array(z.string().min(1))
});

export const factCheckerInputSchema = z.object({
  claims: z.array(z.string().min(1)).min(1),
  evidence: z.array(evidenceItemSchema)
});
export const factCheckerOutputSchema = z.object({
  verdicts: z.array(z.object({
    claim: z.string().min(1),
    verdict: z.enum(["supported", "mixed", "unsupported", "unknown"]),
    confidence: z.number().min(0).max(1),
    reason: z.string().min(1),
    sourceIds: z.array(z.string().min(1))
  })),
  overallRisk: z.enum(["low", "medium", "high"]),
  unresolvedClaims: z.array(z.string().min(1))
});

export const strategistInputSchema = z.object({
  topic: z.string().min(1),
  researchSummary: z.string().min(1),
  audience: z.string().min(1),
  constraints: z.array(z.string().min(1)).default([])
});
export const strategistOutputSchema = z.object({
  thesis: z.string().min(1),
  angles: z.array(z.string().min(1)),
  narrativeArc: z.array(z.string().min(1)),
  differentiation: z.string().min(1),
  recommendation: z.enum(["proceed", "revise", "stop"])
});

export const audienceInputSchema = z.object({
  topic: z.string().min(1),
  audience: z.string().min(1),
  context: z.string().default("")
});
export const audienceOutputSchema = z.object({
  needs: z.array(z.string().min(1)),
  objections: z.array(z.string().min(1)),
  curiosityTriggers: z.array(z.string().min(1)),
  comprehensionRisks: z.array(z.string().min(1)),
  preferredTone: z.string().min(1)
});

export const counterpointInputSchema = z.object({
  thesis: z.string().min(1),
  supportingClaims: z.array(z.string().min(1)).default([]),
  evidence: z.array(evidenceItemSchema).default([])
});
export const counterpointOutputSchema = z.object({
  counterarguments: z.array(z.string().min(1)),
  weakAssumptions: z.array(z.string().min(1)),
  missingEvidence: z.array(z.string().min(1)),
  recommendedRevisions: z.array(z.string().min(1)),
  robustnessScore: z.number().min(0).max(100)
});

export const writerInputSchema = z.object({
  topic: z.string().min(1),
  thesis: z.string().min(1),
  durationSeconds: z.number().int().min(15).max(3600),
  audienceInsights: z.array(z.string().min(1)).default([]),
  evidence: z.array(evidenceItemSchema).default([])
});
export const writerOutputSchema = z.object({
  title: z.string().min(1),
  hook: z.string().min(1),
  sections: z.array(z.object({
    id: z.string().min(1),
    purpose: z.string().min(1),
    narration: z.string().min(1),
    evidenceClaims: z.array(z.string().min(1))
  })).min(1),
  fullScript: z.string().min(1),
  estimatedDurationSeconds: z.number().positive()
});

export const scriptCriticInputSchema = z.object({
  script: writerOutputSchema,
  goals: z.array(z.string().min(1)).default([]),
  minimumScore: z.number().min(0).max(100).default(75)
});
export const scriptCriticOutputSchema = z.object({
  score: z.number().min(0).max(100),
  passed: z.boolean(),
  problems: z.array(z.object({
    severity: z.enum(["info", "warning", "error"]),
    sectionId: z.string().optional(),
    message: z.string().min(1)
  })),
  revisions: z.array(z.string().min(1)),
  strengths: z.array(z.string().min(1))
});

export const visualDirectorInputSchema = z.object({
  script: writerOutputSchema,
  brand: z.object({
    tone: z.string().default("清晰、现代"),
    primaryColor: z.string().default("#2F74FF"),
    aspectRatio: z.string().default("16:9")
  }).default({})
});
export const visualDirectorOutputSchema = z.object({
  visualLanguage: z.string().min(1),
  palette: z.array(z.string().min(1)).min(2),
  typography: z.array(z.string().min(1)),
  shotRules: z.array(z.string().min(1)),
  forbiddenPatterns: z.array(z.string().min(1)),
  transitionStyle: z.string().min(1)
});

export const storyboardInputSchema = z.object({
  script: writerOutputSchema,
  visualDirection: visualDirectorOutputSchema
});
export const storyboardOutputSchema = z.object({
  scenes: z.array(z.object({
    sceneId: z.string().min(1),
    startSeconds: z.number().nonnegative(),
    endSeconds: z.number().positive(),
    narration: z.string().min(1),
    visualIntent: z.string().min(1),
    layout: z.string().min(1),
    onScreenText: z.array(z.string().min(1)),
    assetQueries: z.array(z.string().min(1))
  })).min(1),
  totalDurationSeconds: z.number().positive()
});

export const assetPlannerInputSchema = z.object({
  scenes: storyboardOutputSchema.shape.scenes,
  candidates: z.array(sourceCandidateSchema).default([]),
  allowGeneratedAssets: z.boolean().default(true)
});
export const assetPlannerOutputSchema = z.object({
  assignments: z.array(z.object({
    sceneId: z.string().min(1),
    assetType: z.enum(["source", "generated", "graphic", "none"]),
    assetId: z.string().optional(),
    promptOrQuery: z.string().min(1),
    licenseNote: z.string().min(1)
  })),
  gaps: z.array(z.string().min(1)),
  estimatedAssetCount: z.number().int().nonnegative()
});

export const voiceDirectorInputSchema = z.object({
  script: writerOutputSchema,
  preferences: z.object({
    language: z.string().default("zh-CN"),
    voiceId: z.string().optional(),
    pace: z.enum(["slow", "medium", "fast"]).default("medium"),
    tone: z.string().default("自然、有判断力")
  }).default({})
});
export const voiceDirectorOutputSchema = z.object({
  provider: z.string().min(1),
  voiceId: z.string().min(1),
  style: z.string().min(1),
  segments: z.array(z.object({
    id: z.string().min(1),
    text: z.string().min(1),
    pace: z.number().positive(),
    emphasis: z.array(z.string().min(1)),
    pauseAfterMs: z.number().int().nonnegative()
  })).min(1),
  requiresPreview: z.boolean()
});

export const qaDirectorInputSchema = z.object({
  artifacts: z.array(z.object({
    type: z.string().min(1),
    id: z.string().min(1),
    status: z.enum(["ready", "missing", "failed"])
  })),
  checks: z.array(z.string().min(1)).default([])
});
export const qaDirectorOutputSchema = z.object({
  score: z.number().min(0).max(100),
  passed: z.boolean(),
  issues: z.array(z.object({
    severity: z.enum(["info", "warning", "blocking"]),
    artifactId: z.string().optional(),
    message: z.string().min(1)
  })),
  recommendations: z.array(z.string().min(1)),
  releaseDecision: z.enum(["approve", "revise", "reject"])
});

export type DirectorInput = z.infer<typeof directorInputSchema>;
export type DirectorOutput = z.infer<typeof directorOutputSchema>;
export type ScoutInput = z.infer<typeof scoutInputSchema>;
export type ScoutOutput = z.infer<typeof scoutOutputSchema>;
export type ResearcherInput = z.infer<typeof researcherInputSchema>;
export type ResearcherOutput = z.infer<typeof researcherOutputSchema>;
export type FactCheckerInput = z.infer<typeof factCheckerInputSchema>;
export type FactCheckerOutput = z.infer<typeof factCheckerOutputSchema>;
export type StrategistInput = z.infer<typeof strategistInputSchema>;
export type StrategistOutput = z.infer<typeof strategistOutputSchema>;
export type AudienceInput = z.infer<typeof audienceInputSchema>;
export type AudienceOutput = z.infer<typeof audienceOutputSchema>;
export type CounterpointInput = z.infer<typeof counterpointInputSchema>;
export type CounterpointOutput = z.infer<typeof counterpointOutputSchema>;
export type WriterInput = z.infer<typeof writerInputSchema>;
export type WriterOutput = z.infer<typeof writerOutputSchema>;
export type ScriptCriticInput = z.infer<typeof scriptCriticInputSchema>;
export type ScriptCriticOutput = z.infer<typeof scriptCriticOutputSchema>;
export type VisualDirectorInput = z.infer<typeof visualDirectorInputSchema>;
export type VisualDirectorOutput = z.infer<typeof visualDirectorOutputSchema>;
export type StoryboardInput = z.infer<typeof storyboardInputSchema>;
export type StoryboardOutput = z.infer<typeof storyboardOutputSchema>;
export type AssetPlannerInput = z.infer<typeof assetPlannerInputSchema>;
export type AssetPlannerOutput = z.infer<typeof assetPlannerOutputSchema>;
export type VoiceDirectorInput = z.infer<typeof voiceDirectorInputSchema>;
export type VoiceDirectorOutput = z.infer<typeof voiceDirectorOutputSchema>;
export type QADirectorInput = z.infer<typeof qaDirectorInputSchema>;
export type QADirectorOutput = z.infer<typeof qaDirectorOutputSchema>;
