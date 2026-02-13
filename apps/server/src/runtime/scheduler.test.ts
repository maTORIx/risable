import { describe, expect, it } from "bun:test";
import {
  createSessionId,
  createTaskId,
  type AgentEvent,
  type Task
} from "@risable/core";
import { TaskScheduler } from "./scheduler";

const createTask = (priority: "P0" | "P1" | "P2", title: string): Task => {
  const now = new Date().toISOString();
  return {
    id: createTaskId(),
    sessionId: createSessionId(),
    parentTaskId: null,
    title,
    goal: title,
    priority,
    status: "queued",
    assignee: null,
    createdAt: now,
    updatedAt: now
  };
};

describe("TaskScheduler", () => {
  it("runs higher priority tasks first", async () => {
    const t1 = createTask("P1", "first");
    const t2 = createTask("P0", "second");
    const t3 = createTask("P2", "third");
    const map = new Map<string, Task>([
      [t1.id, t1],
      [t2.id, t2],
      [t3.id, t3]
    ]);
    const started: string[] = [];
    const events: AgentEvent[] = [];

    const scheduler = new TaskScheduler(
      {
        getTaskById: (id) => map.get(id) ?? null,
        upsertTask: (task) => {
          map.set(task.id, task);
          return task;
        },
        insertEvent: (event) => {
          events.push(event);
          return event;
        }
      },
      async (task) => {
        started.push(task.title);
      },
      {},
      1
    );

    scheduler.enqueue(t1.id, t1.priority);
    scheduler.enqueue(t2.id, t2.priority);
    scheduler.enqueue(t3.id, t3.priority);

    const idle = await scheduler.onIdle();
    expect(idle).toBe(true);
    expect(started).toEqual(["first", "second", "third"]);
    // First task starts immediately. Remaining queue honors priority.
    expect(started[1]).toBe("second");
    expect(started[2]).toBe("third");
    expect(events.length).toBe(6);
  });

  it("never exceeds max concurrency", async () => {
    const tasks = Array.from({ length: 6 }, (_, i) => createTask("P1", `t${i}`));
    const map = new Map<string, Task>(tasks.map((t) => [t.id, t]));
    let current = 0;
    let maxObserved = 0;

    const scheduler = new TaskScheduler(
      {
        getTaskById: (id) => map.get(id) ?? null,
        upsertTask: (task) => {
          map.set(task.id, task);
          return task;
        },
        insertEvent: (event) => event
      },
      async () => {
        current += 1;
        maxObserved = Math.max(maxObserved, current);
        await new Promise((r) => setTimeout(r, 15));
        current -= 1;
      },
      {},
      2
    );

    for (const task of tasks) {
      scheduler.enqueue(task.id, task.priority);
    }
    const idle = await scheduler.onIdle();
    expect(idle).toBe(true);
    expect(maxObserved).toBe(2);
  });
});
