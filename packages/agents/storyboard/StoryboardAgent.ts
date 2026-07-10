import { DEFAULT_VIDEO_SPEC } from "@hot-explainer/shared";

export function generateStoryboard(script: { chapters?: Array<{ chapter_id: string; title: string; duration: number; voiceover: string; key_points: string[] }>; title?: string }) {
  let cursor = 0;
  const layouts = ["fullscreen-title", "quote-card", "dashboard", "flowchart", "comparison", "conclusion"] as const;
  const scenes = (script.chapters ?? []).map((chapter, index) => {
    const start = cursor;
    const end = cursor + chapter.duration;
    cursor = end;
    return {
      scene_id: `scene_${String(index + 1).padStart(3, "0")}`,
      start_time: start,
      end_time: end,
      voiceover: chapter.voiceover,
      visual_type: index === 0 ? "kinetic_typography" : index === 1 ? "keyword_cards" : "animated_explainer_cards",
      animation_type: index === 0 ? "hook_title_punch_in" : index === 1 ? "keyword_pop_sequence" : "staggered_panels",
      on_screen_text: [chapter.title, ...chapter.key_points],
      key_points: chapter.key_points,
      layout: "landscape-safe-area",
      scene_layout: layouts[index] ?? "dashboard",
      remotion_component: index === 0 ? "HookTitleScene" : index === 1 ? "LayeredConceptScene" : index === 2 ? "LayeredConceptScene" : index === 3 ? "FlowchartScene" : "ConclusionScene",
      motion_canvas_scene: null,
      transition: "fade",
      bgm_mood: "shortform_clean_pulse",
      sfx: ["hit", "pop", "whoosh"],
      assets_needed: ["soft-cream-background", "layered-cards", "minimal-icons", "ghosted-panels", "large-bottom-caption"]
    };
  });

  return {
    json: {
      video: {
        ...DEFAULT_VIDEO_SPEC,
        duration_seconds: cursor
      },
      scenes
    },
    markdown: `# Storyboard\n\n${scenes.map((scene) => `## ${scene.scene_id} ${scene.start_time}s-${scene.end_time}s\n- Layout: ${scene.scene_layout}\n- Component: ${scene.remotion_component}\n- Text: ${scene.on_screen_text.join(" / ")}`).join("\n\n")}`
  };
}
