import { z, type ZodTypeAny } from "zod";
import { SceneRegistry, type SceneDefinition } from "./registry";

const text = z.string().trim().min(1);
const titleAndPointsSchema = z.object({
  title: text,
  points: z.array(text).min(1).max(8)
}).strict();
const titleAndNodesSchema = z.object({
  title: text,
  nodes: z.array(text).min(1).max(8)
}).strict();

export const titleScenePropsSchema = z.object({
  title: text,
  subtitle: text
}).strict();
export const quoteScenePropsSchema = titleAndPointsSchema;
export const comparisonScenePropsSchema = titleAndPointsSchema;
export const timelineScenePropsSchema = titleAndNodesSchema;
export const processScenePropsSchema = titleAndNodesSchema;
export const dashboardScenePropsSchema = titleAndPointsSchema;
export const codeScenePropsSchema = titleAndPointsSchema;
export const calloutScenePropsSchema = titleAndPointsSchema;

export const BUILTIN_SCENE_IDS = [
  "title",
  "quote",
  "comparison",
  "timeline",
  "process",
  "dashboard",
  "code",
  "callout"
] as const;

export type BuiltinSceneId = (typeof BUILTIN_SCENE_IDS)[number];

function defineScene<TSchema extends ZodTypeAny>(
  definition: Omit<SceneDefinition, "propsSchema" | "extractDisplayText"> & {
    propsSchema: TSchema;
    extractDisplayText: (props: z.infer<TSchema>) => string[];
  }
): SceneDefinition {
  return {
    ...definition,
    extractDisplayText: (props: unknown) => definition.extractDisplayText(definition.propsSchema.parse(props))
  };
}

const sceneModule = (file: string) => `@hot-explainer/remotion/scenes/${file}`;

export const BUILTIN_SCENES: readonly SceneDefinition[] = [
  defineScene({
    id: "title",
    componentName: "HookTitleScene",
    modulePath: sceneModule("HookTitleScene"),
    description: "Opening title or chapter reset with one dominant claim.",
    propsSchema: titleScenePropsSchema,
    duration: { minSeconds: 1.5, maxSeconds: 12 },
    textBudget: { maxCharacters: 90, maxLongestText: 42, maxTextItems: 2 },
    extractDisplayText: (props) => [props.title, props.subtitle]
  }),
  defineScene({
    id: "quote",
    componentName: "QuoteCardScene",
    modulePath: sceneModule("QuoteCardScene"),
    description: "A quotation or attributed point presented as a focused card.",
    propsSchema: quoteScenePropsSchema,
    duration: { minSeconds: 2, maxSeconds: 20 },
    textBudget: { maxCharacters: 130, maxLongestText: 72, maxTextItems: 4 },
    extractDisplayText: (props) => [props.title, ...props.points]
  }),
  defineScene({
    id: "comparison",
    componentName: "ComparisonTableScene",
    modulePath: sceneModule("ComparisonTableScene"),
    description: "Side-by-side differences, alternatives, or before-and-after evidence.",
    propsSchema: comparisonScenePropsSchema,
    duration: { minSeconds: 2, maxSeconds: 24 },
    textBudget: { maxCharacters: 150, maxLongestText: 44, maxTextItems: 7 },
    extractDisplayText: (props) => [props.title, ...props.points]
  }),
  defineScene({
    id: "timeline",
    componentName: "TimelineScene",
    modulePath: sceneModule("TimelineScene"),
    description: "Chronological events with a clear order.",
    propsSchema: timelineScenePropsSchema,
    duration: { minSeconds: 2, maxSeconds: 25 },
    textBudget: { maxCharacters: 160, maxLongestText: 38, maxTextItems: 7 },
    extractDisplayText: (props) => [props.title, ...props.nodes]
  }),
  defineScene({
    id: "process",
    componentName: "FlowchartScene",
    modulePath: sceneModule("FlowchartScene"),
    description: "Ordered process, causal chain, or agent handoff.",
    propsSchema: processScenePropsSchema,
    duration: { minSeconds: 2, maxSeconds: 25 },
    textBudget: { maxCharacters: 160, maxLongestText: 38, maxTextItems: 7 },
    extractDisplayText: (props) => [props.title, ...props.nodes]
  }),
  defineScene({
    id: "dashboard",
    componentName: "DashboardScene",
    modulePath: sceneModule("DashboardScene"),
    description: "Metrics, evidence, and compact findings.",
    propsSchema: dashboardScenePropsSchema,
    duration: { minSeconds: 2, maxSeconds: 25 },
    textBudget: { maxCharacters: 150, maxLongestText: 42, maxTextItems: 6 },
    extractDisplayText: (props) => [props.title, ...props.points]
  }),
  defineScene({
    id: "code",
    componentName: "CodeBlockScene",
    modulePath: sceneModule("CodeBlockScene"),
    description: "A technical example expressed through a short code or command sequence.",
    propsSchema: codeScenePropsSchema,
    duration: { minSeconds: 2, maxSeconds: 25 },
    textBudget: { maxCharacters: 210, maxLongestText: 78, maxTextItems: 7 },
    extractDisplayText: (props) => [props.title, ...props.points]
  }),
  defineScene({
    id: "callout",
    componentName: "ConclusionScene",
    modulePath: sceneModule("ConclusionScene"),
    description: "A conclusion, warning, or single memorable takeaway.",
    propsSchema: calloutScenePropsSchema,
    duration: { minSeconds: 1.5, maxSeconds: 20 },
    textBudget: { maxCharacters: 110, maxLongestText: 48, maxTextItems: 5 },
    extractDisplayText: (props) => [props.title, ...props.points]
  })
];

export function createBuiltinSceneRegistry(): SceneRegistry {
  return new SceneRegistry(BUILTIN_SCENES);
}
