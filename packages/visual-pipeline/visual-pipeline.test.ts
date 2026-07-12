import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  BUILTIN_SCENE_IDS,
  createBuiltinSceneRegistry,
  generateFallbackShots,
  runVisualQa,
  scriptBeatPlanSchema,
  validateVisualDirectorSelection,
  visualScenePlanSchema,
  type ScriptBeatPlan,
  type VisualShot
} from "./index";

describe("visual pipeline schemas", () => {
  it("validates sentence-to-beat references, timing and shot plans", () => {
    const plan = createBeatPlan();
    assert.equal(scriptBeatPlanSchema.parse(plan).beats.length, 4);

    const generated = generateFallbackShots(plan);
    assert.equal(visualScenePlanSchema.parse(generated).shots.length, 4);

    const invalid = structuredClone(plan);
    invalid.beats[1]!.sentenceIds = ["missing-sentence"];
    invalid.beats[1]!.startSeconds = 2;
    const result = scriptBeatPlanSchema.safeParse(invalid);
    assert.equal(result.success, false);
    if (!result.success) {
      assert.match(result.error.message, /Unknown sentence id/);
      assert.match(result.error.message, /must not overlap/);
    }
  });

  it("ships a closed set of renderable scene component contracts", () => {
    const registry = createBuiltinSceneRegistry();
    assert.deepEqual(registry.list().map((scene) => scene.id), [...BUILTIN_SCENE_IDS]);
    assert.equal(registry.get("title")?.componentName, "HookTitleScene");
    assert.equal(registry.get("process")?.componentName, "FlowchartScene");
    assert.equal(registry.validate("title", { title: "一个判断", subtitle: "一句解释" }).success, true);
    assert.equal(registry.validate("title", { rawTsx: "<div />" }).success, false);
  });
});

describe("VisualDirector contract", () => {
  it("rejects unknown and non-allowlisted scene selections before rendering", () => {
    const request = {
      beat: createBeatPlan().beats[0],
      allowedSceneIds: ["title"],
      previousSceneIds: []
    };
    const result = validateVisualDirectorSelection(request, {
      beatId: "beat-1",
      sceneId: "raw-generated-layout",
      props: { title: "unsafe" },
      rationale: "model requested an unregistered layout",
      confidence: 0.8
    }, createBuiltinSceneRegistry());

    assert.equal(result.success, false);
    if (!result.success) {
      assert.ok(result.issues.some((issue) => issue.code === "scene_not_allowed"));
      assert.ok(result.issues.some((issue) => issue.code === "unknown_scene"));
    }
  });
});

describe("visual QA", () => {
  it("reports unknown scenes instead of silently falling back to arbitrary layouts", () => {
    const report = runVisualQa([
      shot({ sceneId: "unknown-layout", props: { title: "Unknown" } })
    ], createBuiltinSceneRegistry());

    assert.equal(report.passed, false);
    assert.equal(report.issues[0]?.code, "unknown_scene");
  });

  it("detects on-screen text overflow using per-scene budgets", () => {
    const report = runVisualQa([
      shot({
        sceneId: "title",
        props: {
          title: "这是一个明显超出标题安全区的超长文本，它不应该在画面中被硬塞进一行，否则就会导致视觉溢出",
          subtitle: "只保留必要解释"
        }
      })
    ], createBuiltinSceneRegistry());

    assert.ok(report.issues.some((issue) => issue.code === "text_overflow"));
    assert.equal(report.passed, false);
  });

  it("warns about consecutive repeated scenes and blocks empty props or invalid duration", () => {
    const report = runVisualQa([
      shot({ shotId: "shot-001", sceneId: "callout", props: { title: "结论一", points: ["要点"] } }),
      shot({ shotId: "shot-002", sceneId: "callout", startSeconds: 4, endSeconds: 8, props: { title: "结论二", points: ["要点"] } }),
      shot({ shotId: "shot-003", sceneId: "title", startSeconds: 8, endSeconds: 8.5, props: {} })
    ], createBuiltinSceneRegistry());

    assert.ok(report.issues.some((issue) => issue.code === "duplicate_scene" && issue.severity === "warning"));
    assert.ok(report.issues.some((issue) => issue.code === "empty_props"));
    assert.ok(report.issues.some((issue) => issue.code === "invalid_props"));
    assert.ok(report.issues.some((issue) => issue.code === "duration_out_of_range"));
    assert.equal(report.passed, false);
  });
});

describe("deterministic fallback shots", () => {
  it("generates stable registered shots from script beats", () => {
    const plan = createBeatPlan();
    const first = generateFallbackShots(plan);
    const second = generateFallbackShots(structuredClone(plan));

    assert.deepEqual(first, second);
    assert.deepEqual(first.shots.map((item) => item.sceneId), ["title", "dashboard", "comparison", "callout"]);
    assert.deepEqual(first.shots.map((item) => item.shotId), ["shot-001", "shot-002", "shot-003", "shot-004"]);

    const qa = runVisualQa(first.shots, createBuiltinSceneRegistry());
    assert.equal(qa.passed, true);
  });

  it("keeps generated title subtitles inside the composition text budget", () => {
    const plan = createBeatPlan();
    plan.beats[0] = {
      ...plan.beats[0]!,
      narration: "这是一条很长的开场说明，用来验证自动生成的标题场景不会把整句口播强行塞进屏幕的副标题区域，从而影响用户观看。"
    };

    const generated = generateFallbackShots(plan);
    const firstShot = generated.shots[0]!;
    const subtitle = String(firstShot.props.subtitle ?? "");

    assert.ok([...subtitle].length <= 42);
    assert.equal(runVisualQa(generated.shots, createBuiltinSceneRegistry()).passed, true);
  });
});

function shot(overrides: Partial<VisualShot> = {}): VisualShot {
  return {
    shotId: "shot-001",
    beatId: "beat-1",
    sceneId: "callout",
    startSeconds: 0,
    endSeconds: 4,
    props: { title: "结论", points: ["关键点"] },
    transition: "cut",
    ...overrides
  };
}

function createBeatPlan(): ScriptBeatPlan {
  return {
    sentences: [
      { sentenceId: "sentence-1", order: 0, text: "这是开场。", estimatedDurationSeconds: 3, keyPhrases: ["开场"] },
      { sentenceId: "sentence-2", order: 1, text: "数据说明问题。", estimatedDurationSeconds: 4, keyPhrases: ["数据"] },
      { sentenceId: "sentence-3", order: 2, text: "对比两种做法。", estimatedDurationSeconds: 4, keyPhrases: ["对比"] },
      { sentenceId: "sentence-4", order: 3, text: "得出结论。", estimatedDurationSeconds: 4, keyPhrases: ["结论"] }
    ],
    beats: [
      {
        beatId: "beat-1",
        order: 0,
        sentenceIds: ["sentence-1"],
        startSeconds: 0,
        endSeconds: 3,
        narration: "先看一个最关键的问题。",
        purpose: "hook",
        onScreenText: ["为什么值得关注？"]
      },
      {
        beatId: "beat-2",
        order: 1,
        sentenceIds: ["sentence-2"],
        startSeconds: 3,
        endSeconds: 7,
        narration: "核心数据证明了这个变化。",
        purpose: "evidence",
        onScreenText: ["关键数据", "增长 42%", "时间减少一半"]
      },
      {
        beatId: "beat-3",
        order: 2,
        sentenceIds: ["sentence-3"],
        startSeconds: 7,
        endSeconds: 11,
        narration: "把传统做法和新方案放在一起对比。",
        purpose: "comparison",
        onScreenText: ["新旧方案对比", "传统：人工串行", "新方案：智能体协作"]
      },
      {
        beatId: "beat-4",
        order: 3,
        sentenceIds: ["sentence-4"],
        startSeconds: 11,
        endSeconds: 15,
        narration: "简单的界面背后，应该是深度的协作能力。",
        purpose: "takeaway",
        onScreenText: ["前端简单，后端深度", "一屏一个判断"]
      }
    ],
    totalDurationSeconds: 15
  };
}
