import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import type { ProjectRequest } from "@hot-explainer/shared";
import { FileProjectStore } from "@hot-explainer/storage";
import { GET, POST } from "../app/api/projects/[projectId]/assets/route";

const request: ProjectRequest = {
  topic: "上传素材测试",
  target_platform: "B站",
  duration: "5分钟",
  language: "中文",
  style: "技术解释",
  persona: "懂技术的朋友",
  time_range: "最近30天",
  source_platforms: ["Web"],
  output_format: "landscape_16_9",
  full_animation: true
};

describe("project asset upload route", () => {
  it("uploads, deduplicates and isolates project assets while rejecting blocked MIME types", async () => {
    const root = await mkdtemp(path.join(tmpdir(), "hot-explainer-upload-route-"));
    const previousStorage = process.env.STORAGE_DIR;
    process.env.STORAGE_DIR = root;
    try {
      const store = new FileProjectStore();
      const firstProject = await store.createProject(request);
      const secondProject = await store.createProject({ ...request, topic: "另一个项目" });
      const params = { params: Promise.resolve({ projectId: firstProject.manifest.project_id }) };

      const firstForm = new FormData();
      firstForm.append("file", new File(["same material"], "素材.txt", { type: "text/plain" }));
      const firstResponse = await POST(new Request("http://localhost/assets", { method: "POST", body: firstForm }), params);
      assert.equal(firstResponse.status, 201);
      const firstPayload = (await firstResponse.json()) as { asset: { assetId: string } };

      const duplicateForm = new FormData();
      duplicateForm.append("file", new File(["same material"], "重命名.txt", { type: "text/plain" }));
      const duplicateResponse = await POST(new Request("http://localhost/assets", { method: "POST", body: duplicateForm }), params);
      const duplicatePayload = (await duplicateResponse.json()) as { asset: { assetId: string } };
      assert.equal(duplicatePayload.asset.assetId, firstPayload.asset.assetId);

      const firstList = await GET(new Request("http://localhost/assets"), params);
      const firstListPayload = (await firstList.json()) as { assets: unknown[] };
      assert.equal(firstListPayload.assets.length, 1);
      const updatedProject = await store.getProject(firstProject.manifest.project_id);
      assert.deepEqual(updatedProject.request.source_asset_ids, [firstPayload.asset.assetId]);

      const secondList = await GET(new Request("http://localhost/assets"), {
        params: Promise.resolve({ projectId: secondProject.manifest.project_id })
      });
      const secondListPayload = (await secondList.json()) as { assets: unknown[] };
      assert.equal(secondListPayload.assets.length, 0);

      const blockedForm = new FormData();
      blockedForm.append("file", new File(["binary"], "danger.exe", { type: "application/x-msdownload" }));
      const blockedResponse = await POST(new Request("http://localhost/assets", { method: "POST", body: blockedForm }), params);
      assert.equal(blockedResponse.status, 400);
    } finally {
      if (previousStorage === undefined) delete process.env.STORAGE_DIR;
      else process.env.STORAGE_DIR = previousStorage;
      await rm(root, { recursive: true, force: true });
    }
  });
});
