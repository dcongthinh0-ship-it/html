import path from "node:path";
import { NextResponse } from "next/server";
import { DirectorOrchestrator } from "@hot-explainer/production-orchestrator";
import { FileProjectStore } from "@hot-explainer/storage";
import { WorkflowRunner } from "@hot-explainer/workflow";

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const projectId = String(body.projectId ?? "");
    if (!projectId) return NextResponse.json({ error: "projectId required" }, { status: 400 });

    const store = new FileProjectStore();
    await store.getProject(projectId);
    const orchestrator = new DirectorOrchestrator({
      legacyRunner: new WorkflowRunner(store),
      repositoryRoot: path.join(store.projectPaths().storageDir, "director-workflows")
    });
    const snapshot = await orchestrator.start(projectId);
    if (snapshot.status !== "succeeded") {
      return NextResponse.json({ error: "本次制作没有完整完成，请稍后重试。" }, { status: 500 });
    }
    return NextResponse.json({ project: await store.getProjectDetail(projectId) });
  } catch {
    return NextResponse.json({ error: "制作暂时没有完成，请稍后重试。" }, { status: 500 });
  }
}
