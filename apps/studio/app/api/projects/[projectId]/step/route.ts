import { NextResponse } from "next/server";
import { WORKFLOW_STEPS, type StepName } from "@hot-explainer/shared";
import { WorkflowRunner } from "@hot-explainer/workflow";
import { FileProjectStore } from "@hot-explainer/storage";

export async function POST(request: Request, { params }: { params: Promise<{ projectId: string }> }) {
  try {
    const { projectId } = await params;
    const body = await request.json();
    const step = body.step as StepName;
    if (!WORKFLOW_STEPS.includes(step)) {
      return NextResponse.json({ error: "Invalid step" }, { status: 400 });
    }
    const runner = new WorkflowRunner();
    await runner.runStep(projectId, step);
    const store = new FileProjectStore();
    return NextResponse.json({ project: await store.getProjectDetail(projectId) });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "步骤执行失败，请稍后重试。" },
      { status: 500 }
    );
  }
}
