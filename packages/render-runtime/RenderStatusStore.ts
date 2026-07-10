import type { RenderStatusRecord, RenderStatusStore } from "./contracts";

export class InMemoryRenderStatusStore implements RenderStatusStore {
  private readonly records = new Map<string, RenderStatusRecord>();

  async save(record: RenderStatusRecord) {
    this.records.set(record.renderId, structuredClone(record));
  }

  get(renderId: string) {
    const record = this.records.get(renderId);
    return record ? structuredClone(record) : undefined;
  }

  list() {
    return [...this.records.values()].map((record) => structuredClone(record));
  }
}

export const noopRenderStatusStore: RenderStatusStore = {
  async save() {
    // Persistence is optional for embedded use; production callers should inject a durable store.
  }
};
