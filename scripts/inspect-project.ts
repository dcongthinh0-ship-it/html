import { FileProjectStore } from "@hot-explainer/storage";
import { getArg } from "./args";

const store = new FileProjectStore();
const projectId = getArg("project");

if (!projectId) {
  const projects = await store.listProjects();
  console.log(JSON.stringify(projects, null, 2));
} else {
  const project = await store.getProjectDetail(projectId);
  console.log(JSON.stringify(project, null, 2));
}
