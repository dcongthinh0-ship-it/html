import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { compareEvaluations, evaluateProject, evaluationFixtures } from "./index";

describe("evaluation baseline", () => {
  it("scores a fixed production fixture", () => {
    const result = evaluateProject(evaluationFixtures[0]);
    assert.equal(result.scores.evidenceCoverage, 100);
    assert.equal(result.scores.renderReadiness, 100);
    assert.ok(result.scores.overall >= 70);
  });

  it("detects regressions between agent/skill/model versions", () => {
    const baseline = evaluateProject(evaluationFixtures[0]);
    const candidate = evaluateProject({
      ...evaluationFixtures[0],
      versions: { agent: "2", skill: "2", model: "cheap" },
      claims: evaluationFixtures[0].claims.map((claim) => ({ ...claim, evidenceIds: [] })),
      render: { ...evaluationFixtures[0].render, outputBytes: 0 }
    });
    const comparison = compareEvaluations(baseline, candidate);
    assert.ok(comparison.regressed.includes("evidenceCoverage"));
    assert.ok(comparison.regressed.includes("renderReadiness"));
  });
});
