import { afterEach, describe, expect, it } from "bun:test";
import {
  createAgentId,
  createEventId,
  createSessionId,
  createTaskId
} from "@risable/core";
import { RisableDb } from "./db";

let db: RisableDb | null = null;

afterEach(() => {
  db?.close();
  db = null;
});

describe("RisableDb", () => {
  it("persists session, task, event, and audit records", () => {
    db = new RisableDb(":memory:");
    db.init();
    const now = new Date().toISOString();
    const sessionId = createSessionId();
    const taskId = createTaskId();
    const agentId = createAgentId();

    db.upsertSession({
      id: sessionId,
      parentSessionId: null,
      rootTaskId: taskId,
      startedAt: now,
      endedAt: null
    });

    db.upsertTask({
      id: taskId,
      sessionId,
      parentTaskId: null,
      title: "Bootstrap service",
      goal: "Deliver base runtime",
      priority: "P0",
      status: "running",
      assignee: agentId,
      createdAt: now,
      updatedAt: now
    });

    db.insertEvent({
      id: createEventId(),
      sessionId,
      taskId,
      agentId,
      type: "task.created",
      payload: { source: "unit-test" },
      timestamp: now
    });

    db.insertAudit({
      id: "audit_1",
      sessionId,
      actor: "agent_supervisor",
      action: "observe",
      target: taskId,
      detail: { result: "ok" },
      timestamp: now
    });

    const tasks = db.listTaskTree(sessionId);
    const sessionEvents = db.listEventsBySession(sessionId);
    const taskEvents = db.listEventsByTask(taskId);
    expect(tasks.length).toBe(1);
    expect(tasks[0]?.goal).toBe("Deliver base runtime");
    expect(tasks[0]?.status).toBe("running");
    expect(sessionEvents.length).toBe(1);
    expect(taskEvents.length).toBe(1);
    expect(taskEvents[0]?.type).toBe("task.created");
  });

  it("rejects malformed task payloads via schema checks", () => {
    db = new RisableDb(":memory:");
    db.init();
    const now = new Date().toISOString();
    const sessionId = createSessionId();
    const taskId = createTaskId();

    expect(() =>
      db?.upsertTask({
        id: taskId,
        sessionId,
        parentTaskId: null,
        title: "x",
        goal: "x",
        priority: "P9",
        status: "running",
        assignee: null,
        createdAt: now,
        updatedAt: now
      })
    ).toThrow("Invalid Task");
  });
});
