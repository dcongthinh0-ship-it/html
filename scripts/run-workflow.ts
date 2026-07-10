import { WorkflowRunner } from "@hot-explainer/workflow";
import { getArg } from "./args";

const projectId = getArg("project");
if (!projectId) {
  console.error("Usage: npm run workflow -- --project <project_id>");
  process.exit(1);
}

const runner = new WorkflowRunner();
const project = await runner.runAll(projectId);
console.log(JSON.stringify(project, null, 2));
