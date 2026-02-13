import { createEventId, type AgentEvent, type Task, type TaskId } from "@risable/core";

type Priority = "P0" | "P1" | "P2";

type SchedulerStore = {
  getTaskById: (taskId: string) => Task | null;
  upsertTask: (task: Task) => Task;
  insertEvent: (event: AgentEvent) => AgentEvent;
};

type SchedulerHooks = {
  onTaskStarted?: (task: Task) => void;
  onTaskFinished?: (task: Task) => void;
};

type ExecuteFn = (task: Task) => Promise<void>;

type QueueItem = {
  taskId: TaskId;
  priority: Priority;
};

export type SchedulerSnapshot = {
  running: number;
  queued: number;
  queuedByPriority: Record<Priority, number>;
  runningTaskIds: TaskId[];
};

const priorityOrder: Record<Priority, number> = {
  P0: 0,
  P1: 1,
  P2: 2
};

const sleep = (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms));

export class TaskScheduler {
  private readonly queue: QueueItem[] = [];
  private readonly running = new Set<TaskId>();

  constructor(
    private readonly store: SchedulerStore,
    private readonly execute: ExecuteFn,
    private readonly hooks: SchedulerHooks = {},
    private readonly maxConcurrency = 4
  ) {}

  enqueue(taskId: TaskId, priority: Priority): void {
    this.queue.push({ taskId, priority });
    this.queue.sort((a, b) => priorityOrder[a.priority] - priorityOrder[b.priority]);
    this.drain();
  }

  getSnapshot(): SchedulerSnapshot {
    const counts: Record<Priority, number> = { P0: 0, P1: 0, P2: 0 };
    for (const item of this.queue) {
      counts[item.priority] += 1;
    }
    return {
      running: this.running.size,
      queued: this.queue.length,
      queuedByPriority: counts,
      runningTaskIds: [...this.running]
    };
  }

  async onIdle(timeoutMs = 2_000): Promise<boolean> {
    const started = Date.now();
    while (Date.now() - started < timeoutMs) {
      if (this.running.size === 0 && this.queue.length === 0) {
        return true;
      }
      await sleep(10);
    }
    return false;
  }

  private drain(): void {
    while (this.running.size < this.maxConcurrency) {
      const item = this.queue.shift();
      if (!item) {
        return;
      }
      const task = this.store.getTaskById(item.taskId);
      if (!task) {
        continue;
      }
      this.startTask(task);
    }
  }

  private startTask(task: Task): void {
    const now = new Date().toISOString();
    const runningTask: Task = {
      ...task,
      status: "running",
      updatedAt: now
    };
    this.store.upsertTask(runningTask);
    this.store.insertEvent({
      id: createEventId(),
      sessionId: runningTask.sessionId,
      taskId: runningTask.id,
      agentId: null,
      type: "task.updated",
      payload: { status: "running" },
      timestamp: now
    });
    this.hooks.onTaskStarted?.(runningTask);

    this.running.add(runningTask.id);
    void this.execute(runningTask)
      .then(() => {
        const finishedAt = new Date().toISOString();
        const doneTask: Task = {
          ...runningTask,
          status: "succeeded",
          updatedAt: finishedAt
        };
        this.store.upsertTask(doneTask);
        this.store.insertEvent({
          id: createEventId(),
          sessionId: doneTask.sessionId,
          taskId: doneTask.id,
          agentId: null,
          type: "task.updated",
          payload: { status: "succeeded" },
          timestamp: finishedAt
        });
        this.hooks.onTaskFinished?.(doneTask);
      })
      .catch((error) => {
        const failedAt = new Date().toISOString();
        const failedTask: Task = {
          ...runningTask,
          status: "failed",
          updatedAt: failedAt
        };
        this.store.upsertTask(failedTask);
        this.store.insertEvent({
          id: createEventId(),
          sessionId: failedTask.sessionId,
          taskId: failedTask.id,
          agentId: null,
          type: "task.updated",
          payload: {
            status: "failed",
            message: error instanceof Error ? error.message : "unknown"
          },
          timestamp: failedAt
        });
        this.hooks.onTaskFinished?.(failedTask);
      })
      .finally(() => {
        this.running.delete(runningTask.id);
        this.drain();
      });
  }
}
