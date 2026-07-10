import { FileProjectStore } from "@hot-explainer/storage";
import type { ProjectRequest } from "@hot-explainer/shared";
import { getArg } from "./args";

const topic = getArg("topic", "AI 工具");

const request: ProjectRequest = {
  topic,
  target_platform: "B站",
  duration: "5分钟",
  language: "中文",
  style: "技术解释",
  persona: "懂技术的朋友",
  time_range: "最近30天",
  source_platforms: ["YouTube", "GitHub", "Product Hunt", "Hacker News", "Web"],
  output_format: "landscape_16_9",
  full_animation: true
};

const store = new FileProjectStore();
const project = await store.createProject(request, getArg("name", topic));
console.log(JSON.stringify(project, null, 2));
