import assert from "node:assert/strict";
import { test } from "node:test";
import { z } from "zod";
import {
  SkillRegistry,
  compileSkillPrompt,
  defineSkill,
  loadSkillFromMarkdown,
  type SkillDefinition
} from "./index";

const inputSchema = z.object({ topic: z.string().min(1) });
const outputSchema = z.object({ findings: z.array(z.string()) });

function skill(version = "1.0.0"): SkillDefinition<
  z.infer<typeof inputSchema>,
  z.infer<typeof outputSchema>
> {
  return defineSkill({
    id: "social-research",
    version,
    name: "Social research",
    description: "Finds credible material across social platforms.",
    instructions: "Search broadly.\r\n\r\nVerify every material source.",
    inputSchema,
    outputSchema,
    requiredTools: ["browser.open", "web.search"],
    agentCompatibility: ["researcher", "scout"],
    evaluationRubric: {
      minimumPassingScore: 0.8,
      criteria: [
        { id: "credibility", description: "Sources are credible.", weight: 0.4 },
        {
          id: "coverage",
          description: "Major platforms are covered.",
          weight: 0.6,
          minimumScore: 0.7
        }
      ]
    }
  });
}

test("registers code-defined skills as immutable definitions", () => {
  const definition = skill();
  assert.equal(definition.inputSchema.parse({ topic: "agents" }).topic, "agents");
  assert.equal(definition.instructions, "Search broadly.\n\nVerify every material source.");
  assert.equal(Object.isFrozen(definition), true);
  assert.equal(Object.isFrozen(definition.requiredTools), true);
  assert.equal(Object.isFrozen(definition.evaluationRubric), true);
  assert.equal(Object.isFrozen(definition.evaluationRubric.criteria), true);
  assert.equal(Object.isFrozen(definition.evaluationRubric.criteria[0]), true);
});

test("registry stores an immutable copy instead of caller-owned collections", () => {
  const requiredTools = ["web.search"];
  const criteria = [{ id: "quality", description: "Output is useful.", weight: 1 }];
  const registry = new SkillRegistry();
  const registered = registry.register({
    id: "copy-test",
    version: "1.0.0",
    name: "Copy test",
    description: "Verifies registry isolation.",
    instructions: "Return a valid result.",
    inputSchema,
    outputSchema,
    requiredTools,
    agentCompatibility: [],
    evaluationRubric: { minimumPassingScore: 0.5, criteria }
  });

  requiredTools.push("browser.open");
  criteria[0]!.description = "Caller changed this.";

  assert.deepEqual(registered.requiredTools, ["web.search"]);
  assert.equal(registered.evaluationRubric.criteria[0]?.description, "Output is useful.");
  assert.equal(Object.isFrozen(registered), true);
});

test("loads a skill from Markdown frontmatter and body", () => {
  const loaded = loadSkillFromMarkdown(`---
id: social-research
version: 2.0.0
name: Social research
description: Finds source material
requiredTools:
  - web.search
  - browser.open
agentCompatibility: ["scout", "researcher"]
evaluationRubric:
  minimumPassingScore: 0.75
  criteria:
    - id: coverage
      description: Covers relevant platforms
      weight: 0.6
      minimumScore: 0.7
    - id: credibility
      description: Uses credible sources
      weight: 0.4
---
Search at least two relevant platforms.

Return only verified source URLs.
`, { inputSchema, outputSchema, sourceName: "research.md" });

  assert.equal(loaded.id, "social-research");
  assert.equal(loaded.version, "2.0.0");
  assert.deepEqual(loaded.requiredTools, ["web.search", "browser.open"]);
  assert.deepEqual(loaded.agentCompatibility, ["scout", "researcher"]);
  assert.equal(loaded.evaluationRubric.criteria[0]?.id, "coverage");
  assert.match(loaded.instructions, /Return only verified source URLs\.$/);
});

test("rejects malformed frontmatter", () => {
  assert.throws(
    () => loadSkillFromMarkdown(`---
id: broken
version: not-semver
name: Broken
description: Broken definition
requiredTools: []
agentCompatibility: []
evaluationRubric: {"minimumPassingScore":0.8,"criteria":[]}
---
Do work.
`, { inputSchema, outputSchema, sourceName: "broken.md" }),
    /Invalid broken\.md/
  );

  assert.throws(
    () => loadSkillFromMarkdown("id: missing-fence\n", { inputSchema, outputSchema }),
    /frontmatter must start/
  );
});

test("protects duplicate versions", () => {
  const registry = new SkillRegistry();
  registry.register(skill("1.0.0"));
  assert.throws(() => registry.register(skill("1.0.0")), /already registered/);
});

test("resolves the latest semantic version and exact versions", () => {
  const registry = new SkillRegistry();
  registry.register(skill("1.9.0"));
  registry.register(skill("1.10.0-beta.1"));
  registry.register(skill("1.10.0"));

  assert.equal(registry.resolve("social-research")?.version, "1.10.0");
  assert.equal(registry.resolve("social-research", "1.9.0")?.version, "1.9.0");
  assert.equal(registry.resolve("missing"), undefined);
});

test("compiles deterministic prompts regardless of object key insertion order", () => {
  const definition = skill();
  const first = compileSkillPrompt(definition, {
    agentId: "scout",
    task: "Find animation-friendly sources",
    values: { zeta: 2, nested: { second: true, first: false }, alpha: 1 }
  });
  const second = compileSkillPrompt(definition, {
    agentId: "scout",
    task: "Find animation-friendly sources",
    values: { alpha: 1, nested: { first: false, second: true }, zeta: 2 }
  });

  assert.equal(first, second);
  assert.match(first, /ID: social-research@1\.0\.0/);
  assert.ok(first.indexOf("- coverage") < first.indexOf("- credibility"));
  assert.match(first, /Values: \{"alpha":1,"nested":\{"first":false,"second":true\},"zeta":2\}/);
});
