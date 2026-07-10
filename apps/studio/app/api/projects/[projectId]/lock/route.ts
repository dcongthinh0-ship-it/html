import { NextResponse } from "next/server";
import { WORKFLOW_STEPS, type StepName } from "@hot-explainer/shared";
import { StepLockManager } from "@hot-explainer/workflow";
import { FileProjectStore } from "@hot-explainer/storage";

export async function POST(request: Request, { params }: { params: Promise<{ projectId: string }> }) {
  const { projectId } = await params;
  const body = await request.json();
  const step = body.step as StepName;
  if (!WORKFLOW_STEPS.includes(step)) {
    return NextResponse.json({ error: "Invalid step" }, { status: 400 });
  }
  const manager = new StepLockManager();
  await manager.setLocked(projectId, step, Boolean(body.locked));
  const store = new FileProjectStore();
  return NextResponse.json({ project: await store.getProjectDetail(projectId) });
}
