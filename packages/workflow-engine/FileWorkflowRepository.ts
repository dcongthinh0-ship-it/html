import { createHash, randomUUID } from "node:crypto";
import { mkdir, open, readFile, rename, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import {
  projectIdSchema,
  taskNodeIdSchema,
  workflowRunIdSchema,
  type ProjectId,
  type TaskNodeId,
  type WorkflowRunId
} from "@hot-explainer/domain";
import { idempotentOutputSchema, workflowSnapshotSchema, type IdempotentOutput, type WorkflowSnapshot } from "./state";
import type { WorkflowRepository, WorkflowSnapshotUpdater } from "./WorkflowRepository";

const DEFAULT_STALE_LEASE_MS = 5 * 60 * 1000;
const DEFAULT_LOCK_TIMEOUT_MS = 10_000;
const DEFAULT_LOCK_RETRY_DELAY_MS = 5;

const idempotencyKeySchema = z.string().min(1).max(512);
const ownerIdSchema = z.string().min(1).max(512);
const leaseRecordSchema = z.object({
  ownerId: ownerIdSchema,
  acquiredAt: z.string().datetime({ offset: true })
}).strict();

type LeaseRecord = z.infer<typeof leaseRecordSchema>;

export interface FileWorkflowRepositoryOptions {
  /** Duration after which another owner may recover a node lease. */
  staleLeaseMs?: number;
  /** Disable this when an external process is responsible for lease cleanup. */
  recoverStaleLeases?: boolean;
  /** Maximum wait for short-lived repository mutation guards. */
  lockTimeoutMs?: number;
  /** Poll interval used while waiting for a repository mutation guard. */
  lockRetryDelayMs?: number;
  clock?: () => Date;
}

export interface FileWorkflowRepositoryConfiguration extends FileWorkflowRepositoryOptions {
  rootDirectory: string;
}

function isFileSystemError(error: unknown, code: string): boolean {
  return error instanceof Error && "code" in error && error.code === code;
}

function clone<T>(value: T): T {
  return structuredClone(value);
}

/**
 * Durable JSON repository for workflow state.
 *
 * Snapshot mutations are serialized both inside this instance and between
 * repository instances. JSON writes use a same-directory temporary file and
 * atomic rename, so readers never observe a partially written document.
 */
export class FileWorkflowRepository implements WorkflowRepository {
  private readonly rootDirectory: string;
  private readonly staleLeaseMs: number;
  private readonly recoverStaleLeases: boolean;
  private readonly lockTimeoutMs: number;
  private readonly lockRetryDelayMs: number;
  private readonly clock: () => Date;
  private readonly runQueues = new Map<string, Promise<void>>();
  private readonly outputQueues = new Map<string, Promise<void>>();

  constructor(rootDirectory: string, options?: FileWorkflowRepositoryOptions);
  constructor(configuration: FileWorkflowRepositoryConfiguration);
  constructor(
    rootOrConfiguration: string | FileWorkflowRepositoryConfiguration,
    options: FileWorkflowRepositoryOptions = {}
  ) {
    const configuration = typeof rootOrConfiguration === "string"
      ? { ...options, rootDirectory: rootOrConfiguration }
      : rootOrConfiguration;
    if (!configuration.rootDirectory.trim()) throw new TypeError("rootDirectory cannot be empty");
    if (!Number.isFinite(configuration.staleLeaseMs ?? DEFAULT_STALE_LEASE_MS) || (configuration.staleLeaseMs ?? DEFAULT_STALE_LEASE_MS) < 0) {
      throw new TypeError("staleLeaseMs must be a non-negative finite number");
    }
    if (!Number.isFinite(configuration.lockTimeoutMs ?? DEFAULT_LOCK_TIMEOUT_MS) || (configuration.lockTimeoutMs ?? DEFAULT_LOCK_TIMEOUT_MS) < 0) {
      throw new TypeError("lockTimeoutMs must be a non-negative finite number");
    }
    if (!Number.isFinite(configuration.lockRetryDelayMs ?? DEFAULT_LOCK_RETRY_DELAY_MS) || (configuration.lockRetryDelayMs ?? DEFAULT_LOCK_RETRY_DELAY_MS) < 0) {
      throw new TypeError("lockRetryDelayMs must be a non-negative finite number");
    }

    this.rootDirectory = path.resolve(configuration.rootDirectory);
    this.staleLeaseMs = configuration.staleLeaseMs ?? DEFAULT_STALE_LEASE_MS;
    this.recoverStaleLeases = configuration.recoverStaleLeases ?? true;
    this.lockTimeoutMs = configuration.lockTimeoutMs ?? DEFAULT_LOCK_TIMEOUT_MS;
    this.lockRetryDelayMs = configuration.lockRetryDelayMs ?? DEFAULT_LOCK_RETRY_DELAY_MS;
    this.clock = configuration.clock ?? (() => new Date());
  }

  async createSnapshot(snapshot: WorkflowSnapshot): Promise<void> {
    const parsed = workflowSnapshotSchema.parse(snapshot);
    await this.withRunQueue(parsed.workflowRunId, async () => {
      await this.withFileGuard(this.snapshotGuardPath(parsed.workflowRunId), async () => {
        if (await this.readSnapshot(parsed.workflowRunId) !== undefined) {
          throw new Error(`Workflow run ${parsed.workflowRunId} already exists`);
        }
        await this.writeValidatedJson(this.snapshotPath(parsed.workflowRunId), workflowSnapshotSchema.parse(parsed));
      });
    });
  }

  async getSnapshot(workflowRunId: WorkflowRunId): Promise<WorkflowSnapshot | undefined> {
    const safeWorkflowRunId = workflowRunIdSchema.parse(workflowRunId);
    const snapshot = await this.readSnapshot(safeWorkflowRunId);
    return snapshot === undefined ? undefined : clone(snapshot);
  }

  async updateSnapshot(workflowRunId: WorkflowRunId, updater: WorkflowSnapshotUpdater): Promise<WorkflowSnapshot> {
    const safeWorkflowRunId = workflowRunIdSchema.parse(workflowRunId);
    return this.withRunQueue(safeWorkflowRunId, async () => this.withFileGuard(
      this.snapshotGuardPath(safeWorkflowRunId),
      async () => {
        const current = await this.readSnapshot(safeWorkflowRunId);
        if (current === undefined) throw new Error(`Workflow run ${safeWorkflowRunId} does not exist`);
        const candidate = updater(clone(current));
        const parsed = workflowSnapshotSchema.parse({ ...candidate, revision: current.revision + 1 });
        if (parsed.workflowRunId !== safeWorkflowRunId) {
          throw new Error("A workflow snapshot update cannot change workflowRunId");
        }
        await this.writeValidatedJson(this.snapshotPath(safeWorkflowRunId), parsed);
        return clone(parsed);
      }
    ));
  }

  async getIdempotentOutput(projectId: ProjectId, idempotencyKey: string): Promise<IdempotentOutput | undefined> {
    const safeProjectId = projectIdSchema.parse(projectId);
    const safeIdempotencyKey = idempotencyKeySchema.parse(idempotencyKey);
    const output = await this.readJson(this.idempotentOutputPath(safeProjectId, safeIdempotencyKey), idempotentOutputSchema);
    if (output === undefined) return undefined;
    if (output.projectId !== safeProjectId || output.idempotencyKey !== safeIdempotencyKey) {
      throw new TypeError("Idempotent output path does not match its persisted identity");
    }
    return clone(output);
  }

  async putIdempotentOutput(output: IdempotentOutput): Promise<void> {
    const parsed = idempotentOutputSchema.parse(output);
    const outputPath = this.idempotentOutputPath(parsed.projectId, parsed.idempotencyKey);
    await this.withOutputQueue(outputPath, async () => {
      await this.withFileGuard(`${outputPath}.guard`, async () => {
        const existing = await this.readJson(outputPath, idempotentOutputSchema);
        if (existing !== undefined && JSON.stringify(existing.output) !== JSON.stringify(parsed.output)) {
          throw new Error(`Idempotency key ${parsed.idempotencyKey} already has a different output`);
        }
        await this.writeValidatedJson(outputPath, idempotentOutputSchema.parse(parsed));
      });
    });
  }

  async tryAcquireNodeLease(workflowRunId: WorkflowRunId, taskNodeId: TaskNodeId, ownerId: string): Promise<boolean> {
    const safeWorkflowRunId = workflowRunIdSchema.parse(workflowRunId);
    const safeTaskNodeId = taskNodeIdSchema.parse(taskNodeId);
    const safeOwnerId = ownerIdSchema.parse(ownerId);
    const leasePath = this.leasePath(safeWorkflowRunId, safeTaskNodeId);

    return this.withFileGuard(`${leasePath}.guard`, async () => {
      const existing = await this.readJson(leasePath, leaseRecordSchema);
      if (existing?.ownerId === safeOwnerId) return true;
      if (existing !== undefined) {
        if (!this.recoverStaleLeases || !this.isStale(existing)) return false;
        await unlink(leasePath);
      }

      const lease = leaseRecordSchema.parse({ ownerId: safeOwnerId, acquiredAt: this.clock().toISOString() });
      await mkdir(path.dirname(leasePath), { recursive: true });
      try {
        await writeFile(leasePath, `${JSON.stringify(lease, null, 2)}\n`, { encoding: "utf8", flag: "wx" });
        return true;
      } catch (error) {
        if (isFileSystemError(error, "EEXIST")) return false;
        throw error;
      }
    });
  }

  async releaseNodeLease(workflowRunId: WorkflowRunId, taskNodeId: TaskNodeId, ownerId: string): Promise<void> {
    const safeWorkflowRunId = workflowRunIdSchema.parse(workflowRunId);
    const safeTaskNodeId = taskNodeIdSchema.parse(taskNodeId);
    const safeOwnerId = ownerIdSchema.parse(ownerId);
    const leasePath = this.leasePath(safeWorkflowRunId, safeTaskNodeId);

    await this.withFileGuard(`${leasePath}.guard`, async () => {
      const existing = await this.readJson(leasePath, leaseRecordSchema);
      if (existing?.ownerId === safeOwnerId) await unlink(leasePath);
    });
  }

  private async readSnapshot(workflowRunId: WorkflowRunId): Promise<WorkflowSnapshot | undefined> {
    const snapshot = await this.readJson(this.snapshotPath(workflowRunId), workflowSnapshotSchema);
    if (snapshot !== undefined && snapshot.workflowRunId !== workflowRunId) {
      throw new TypeError("Workflow snapshot path does not match its persisted workflowRunId");
    }
    return snapshot;
  }

  private async readJson<TSchema extends z.ZodTypeAny>(
    filePath: string,
    schema: TSchema
  ): Promise<z.output<TSchema> | undefined> {
    let raw: string;
    try {
      raw = await readFile(filePath, "utf8");
    } catch (error) {
      if (isFileSystemError(error, "ENOENT")) return undefined;
      throw error;
    }
    return schema.parse(JSON.parse(raw) as unknown);
  }

  private async writeValidatedJson<T>(filePath: string, value: T): Promise<void> {
    await mkdir(path.dirname(filePath), { recursive: true });
    const temporaryPath = `${filePath}.${randomUUID()}.tmp`;
    try {
      await writeFile(temporaryPath, `${JSON.stringify(value, null, 2)}\n`, { encoding: "utf8", flag: "wx" });
      await rename(temporaryPath, filePath);
    } catch (error) {
      await unlink(temporaryPath).catch(() => undefined);
      throw error;
    }
  }

  private isStale(lease: LeaseRecord): boolean {
    return this.clock().getTime() - Date.parse(lease.acquiredAt) >= this.staleLeaseMs;
  }

  private snapshotPath(workflowRunId: WorkflowRunId): string {
    const safeWorkflowRunId = workflowRunIdSchema.parse(workflowRunId);
    return path.join(this.rootDirectory, "snapshots", `${safeWorkflowRunId}.json`);
  }

  private snapshotGuardPath(workflowRunId: WorkflowRunId): string {
    const safeWorkflowRunId = workflowRunIdSchema.parse(workflowRunId);
    return path.join(this.rootDirectory, "guards", "snapshots", `${safeWorkflowRunId}.lock`);
  }

  private idempotentOutputPath(projectId: ProjectId, idempotencyKey: string): string {
    const safeProjectId = projectIdSchema.parse(projectId);
    const safeIdempotencyKey = idempotencyKeySchema.parse(idempotencyKey);
    const digest = createHash("sha256").update(safeIdempotencyKey).digest("hex");
    return path.join(this.rootDirectory, "idempotency", safeProjectId, `${digest}.json`);
  }

  private leasePath(workflowRunId: WorkflowRunId, taskNodeId: TaskNodeId): string {
    const safeWorkflowRunId = workflowRunIdSchema.parse(workflowRunId);
    const safeTaskNodeId = taskNodeIdSchema.parse(taskNodeId);
    return path.join(this.rootDirectory, "leases", safeWorkflowRunId, `${safeTaskNodeId}.lock`);
  }

  private async withFileGuard<T>(guardPath: string, operation: () => Promise<T>): Promise<T> {
    await mkdir(path.dirname(guardPath), { recursive: true });
    const token = randomUUID();
    const startedAt = Date.now();
    while (true) {
      let handle: Awaited<ReturnType<typeof open>> | undefined;
      try {
        handle = await open(guardPath, "wx");
        try {
          await handle.writeFile(token, "utf8");
        } finally {
          await handle.close();
          handle = undefined;
        }
        break;
      } catch (error) {
        await handle?.close().catch(() => undefined);
        if (!isFileSystemError(error, "EEXIST")) {
          await unlink(guardPath).catch(() => undefined);
          throw error;
        }
        if (Date.now() - startedAt >= this.lockTimeoutMs) {
          throw new Error(`Timed out waiting for repository lock ${path.basename(guardPath)}`);
        }
        await new Promise<void>((resolve) => setTimeout(resolve, this.lockRetryDelayMs));
      }
    }

    try {
      return await operation();
    } finally {
      let currentToken: string | undefined;
      try {
        currentToken = await readFile(guardPath, "utf8");
      } catch (error) {
        if (!isFileSystemError(error, "ENOENT")) throw error;
      }
      if (currentToken === token) await unlink(guardPath).catch((error: unknown) => {
        if (!isFileSystemError(error, "ENOENT")) throw error;
      });
    }
  }

  private async withRunQueue<T>(workflowRunId: WorkflowRunId, operation: () => Promise<T>): Promise<T> {
    return this.withQueue(this.runQueues, workflowRunId, operation);
  }

  private async withOutputQueue<T>(outputPath: string, operation: () => Promise<T>): Promise<T> {
    return this.withQueue(this.outputQueues, outputPath, operation);
  }

  private async withQueue<T>(queue: Map<string, Promise<void>>, key: string, operation: () => Promise<T>): Promise<T> {
    const previous = queue.get(key) ?? Promise.resolve();
    let release!: () => void;
    const current = new Promise<void>((resolve) => { release = resolve; });
    const tail = previous.then(() => current);
    queue.set(key, tail);
    await previous;
    try {
      return await operation();
    } finally {
      release();
      if (queue.get(key) === tail) queue.delete(key);
    }
  }
}
