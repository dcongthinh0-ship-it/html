import { NextResponse } from "next/server";
import { createProjectSchema } from "@hot-explainer/shared";
import { FileProjectStore } from "@hot-explainer/storage";

export async function GET() {
  const store = new FileProjectStore();
  const projects = await store.listProjects();
  return NextResponse.json({ projects });
}

export async function POST(request: Request) {
  const body = await request.json();
  const parsed = createProjectSchema.parse(body);
  const store = new FileProjectStore();
  const project = await store.createProject(
    {
      topic: parsed.topic,
      source_url: parsed.source_url,
      source_asset_ids: parsed.source_asset_ids,
      target_platform: parsed.target_platform,
      duration: parsed.duration,
      language: parsed.language,
      style: parsed.style,
      persona: parsed.persona,
      time_range: parsed.time_range,
      source_platforms: parsed.source_platforms,
      output_format: parsed.output_format,
      full_animation: parsed.full_animation,
      voice: parsed.voice,
      subtitle_style: parsed.subtitle_style
    },
    parsed.name
  );
  return NextResponse.json({ project }, { status: 201 });
}
