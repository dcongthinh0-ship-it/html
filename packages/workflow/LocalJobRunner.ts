import type { StepName } from "@hot-explainer/shared";
import { FileProjectStore, LogWriter, ProjectPaths } from "@hot-explainer/storage";
import { markStepFailed, markStepRunning, markStepSuccess } from "./StepState";

export class LocalJobRunner {
  constructor(
    private store = new FileProjectStore(),
    private logs = new LogWriter()
  ) {}

  async run(projectId: string, step: StepName, action: () => Promise<void>) {
    const project = await this.store.getProject(projectId);
    if (project.state[step].locked) {
      await this.logs.workflow(projectId, step, "Step is locked, skipped.", "warn");
      return project.state;
    }

    const startedAt = Date.now();
    await this.store.updateState(projectId, (state) => markStepRunning(state, step));
    await this.logs.workflow(projectId, step, "Step started.");

    try {
      await action();
      const state = await this.store.updateState(projectId, (current) => markStepSuccess(current, step, startedAt, ProjectPaths.stepOutputFiles(step)));
      await this.store.updateManifest(projectId, (manifest) => ({ ...manifest, current_step: step }));
      await this.logs.workflow(projectId, step, "Step completed.");
      return state;
    } catch (error) {
      await this.logs.error(projectId, step, error);
      const state = await this.store.updateState(projectId, (current) => markStepFailed(current, step, error, startedAt));
      await this.logs.workflow(projectId, step, error instanceof Error ? error.message : String(error), "error");
      return state;
    }
  }
}
