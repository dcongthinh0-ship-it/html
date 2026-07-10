import { readFile, stat } from "node:fs/promises";
import { NextResponse } from "next/server";
import { FileProjectStore, ProjectPaths } from "@hot-explainer/storage";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request, { params }: { params: Promise<{ projectId: string }> }) {
  try {
    const { projectId } = await params;
    await new FileProjectStore().getProject(projectId);
    const file = new ProjectPaths().file(projectId, "render/final.mp4");
    const fileStats = await stat(file);
    const range = parseRange(request.headers.get("range"), fileStats.size);
    const bytes = await readFile(file);

    if (range) {
      const body = bytes.subarray(range.start, range.end + 1);
      return new Response(body, {
        status: 206,
        headers: videoHeaders(body.byteLength, `bytes ${range.start}-${range.end}/${fileStats.size}`)
      });
    }

    return new Response(bytes, { headers: videoHeaders(bytes.byteLength) });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "成片尚未生成。" },
      { status: 404 }
    );
  }
}

function parseRange(value: string | null, size: number) {
  const match = value?.match(/^bytes=(\d+)-(\d*)$/u);
  if (!match) return null;
  const start = Number(match[1]);
  const requestedEnd = match[2] ? Number(match[2]) : size - 1;
  if (!Number.isSafeInteger(start) || !Number.isSafeInteger(requestedEnd) || start < 0 || start >= size || requestedEnd < start) {
    return null;
  }
  return { start, end: Math.min(requestedEnd, size - 1) };
}

function videoHeaders(length: number, contentRange?: string) {
  return {
    "Accept-Ranges": "bytes",
    "Cache-Control": "private, no-store",
    "Content-Length": String(length),
    "Content-Type": "video/mp4",
    ...(contentRange ? { "Content-Range": contentRange } : {})
  };
}
