import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  jsonValueSchema,
  projectIdSchema,
  projectIdentitySchema,
  timestampSchema
} from "./index";

describe("identifier contracts", () => {
  it("accepts portable opaque identifiers", () => {
    assert.equal(projectIdSchema.parse("project_01J:revision-2"), "project_01J:revision-2");
    assert.equal(projectIdSchema.parse("智能体工具-mrasit09"), "智能体工具-mrasit09");
  });

  it("rejects whitespace and path-like identifiers", () => {
    assert.equal(projectIdSchema.safeParse("project 1").success, false);
    assert.equal(projectIdSchema.safeParse("../project-1").success, false);
    assert.equal(projectIdSchema.safeParse("").success, false);
  });

  it("requires timestamps to include a timezone", () => {
    assert.equal(timestampSchema.safeParse("2026-07-10T10:00:00Z").success, true);
    assert.equal(timestampSchema.safeParse("2026-07-10T10:00:00+08:00").success, true);
    assert.equal(timestampSchema.safeParse("2026-07-10T10:00:00").success, false);
  });

  it("accepts JSON data but rejects non-JSON numeric values", () => {
    assert.deepEqual(jsonValueSchema.parse({ nested: [1, true, null, "value"] }), {
      nested: [1, true, null, "value"]
    });
    assert.equal(jsonValueSchema.safeParse(Number.POSITIVE_INFINITY).success, false);
  });
});

describe("ProjectIdentity", () => {
  it("normalizes a valid identity with the current schema version", () => {
    const project = projectIdentitySchema.parse({
      projectId: "project-1",
      name: "  Agent video studio  ",
      createdAt: "2026-07-10T08:00:00Z",
      updatedAt: "2026-07-10T08:01:00Z"
    });

    assert.equal(project.name, "Agent video studio");
    assert.equal(project.schemaVersion, 1);
  });

  it("rejects lifecycle timestamps in reverse order", () => {
    const result = projectIdentitySchema.safeParse({
      projectId: "project-1",
      name: "Agent video studio",
      createdAt: "2026-07-10T08:01:00Z",
      updatedAt: "2026-07-10T08:00:00Z"
    });

    assert.equal(result.success, false);
  });
});
