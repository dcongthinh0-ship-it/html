import { WorkflowRunner } from "@hot-explainer/workflow";
import { FileProjectStore } from "@hot-explainer/storage";
import { getArg } from "./args";

const projectId = getArg("project");
if (!projectId) {
  console.error("Usage: npm run render -- --project <project_id>");
  process.exit(1);
}

const runner = new WorkflowRunner();
await runner.runStep(projectId, "render");
const store = new FileProjectStore();
const project = await store.getProjectDetail(projectId);
console.log(project.textFiles["render/render-command.txt"]);
console.log(project.textFiles["render/ffmpeg-command.txt"]);
