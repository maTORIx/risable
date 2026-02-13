import { describe, expect, it } from "bun:test";
import { createSessionId, createTaskId, type AgentEvent, type Task } from "@risable/core";
import { SupervisorEngine } from "./supervisor";

const mkTask = (status: Task["status"]): Task => {
  const now = new Date().toISOString();
  return {
    id: createTaskId(),
    sessionId: createSessionId(),
    parentTaskId: null,
    title: "t",
    goal: "g",
    priority: "P1",
    status,
    assignee: null,
    createdAt: now,
    updatedAt: now
  };
};

describe("SupervisorEngine", () => {
  it("detects repeated failures", () => {
    const events: AgentEvent[] = [];
    const engine = new SupervisorEngine(
      {
        insertEvent: (event) => {
          events.push(event);
          return event;
        }
      },
      createSessionId()
    );

    engine.observeTaskFinished(mkTask("failed"));
    engine.observeTaskFinished(mkTask("succeeded"));
    engine.observeTaskFinished(mkTask("failed"));
    engine.observeTaskFinished(mkTask("failed"));
    const alerts = engine.getRecentAlerts();

    expect(alerts.length).toBeGreaterThan(0);
    expect(alerts[0]?.code).toBe("repeated_failures");
    expect(events.length).toBeGreaterThan(0);
  });

  it("detects queue pressure", () => {
    const engine = new SupervisorEngine(
      {
        insertEvent: (event) => event
      },
      createSessionId()
    );

    engine.observeScheduler({
      running: 1,
      queued: 13,
      queuedByPriority: { P0: 5, P1: 4, P2: 4 },
      runningTaskIds: []
    });
    const alerts = engine.getRecentAlerts();

    expect(alerts.length).toBe(1);
    expect(alerts[0]?.code).toBe("queue_pressure");
  });
});
