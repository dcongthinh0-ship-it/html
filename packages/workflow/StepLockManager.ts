import type { StepName } from "@hot-explainer/shared";
import { FileProjectStore } from "@hot-explainer/storage";

export class StepLockManager {
  constructor(private store = new FileProjectStore()) {}

  async setLocked(projectId: string, step: StepName, locked: boolean) {
    return this.store.updateState(projectId, (state) => ({
      ...state,
      [step]: {
        ...state[step],
        locked,
        status: locked ? "locked" : state[step].status === "locked" ? "pending" : state[step].status
      }
    }));
  }
}
