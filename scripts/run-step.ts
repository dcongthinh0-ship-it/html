import { WORKFLOW_STEPS, type StepName } from "@hot-explainer/shared";
import { WorkflowRunner } from "@hot-explainer/workflow";
import { getArg } from "./args";

const projectId = getArg("project");
const step = getArg("step") as StepName;
if (!projectId || !WORKFLOW_STEPS.includes(step)) {
  console.error("Usage: npm run step -- --project <project_id> --step discovery");
  process.exit(1);
}

const runner = new WorkflowRunner();
const state = await runner.runStep(projectId, step);
console.log(JSON.stringify(state, null, 2));
