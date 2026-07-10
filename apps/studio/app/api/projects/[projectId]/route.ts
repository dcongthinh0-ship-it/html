import { NextResponse } from "next/server";
import { FileProjectStore } from "@hot-explainer/storage";

export async function GET(_: Request, { params }: { params: Promise<{ projectId: string }> }) {
  try {
    const { projectId } = await params;
    const store = new FileProjectStore();
    const project = await store.getProjectDetail(projectId);
    return NextResponse.json({ project });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "项目不存在或无法读取。" },
      { status: 404 }
    );
  }
}
