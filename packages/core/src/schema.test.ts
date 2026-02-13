import { describe, expect, it } from "bun:test";
import {
  assertAgent,
  assertAgentEvent,
  assertPermissionRule,
  assertSession,
  assertTask
} from "./validation";

describe("core schema validation", () => {
  it("accepts valid task payload", () => {
    const now = new Date().toISOString();
    const task = assertTask({
      id: "task_1",
      sessionId: "session_1",
      parentTaskId: null,
      title: "Build feature",
      goal: "Ship MVP",
      priority: "P0",
      status: "queued",
      assignee: "agent_exec",
      createdAt: now,
      updatedAt: now
    });
    expect(task.priority).toBe("P0");
  });

  it("rejects invalid task priority", () => {
    const now = new Date().toISOString();
    expect(() =>
      assertTask({
        id: "task_1",
        sessionId: "session_1",
        parentTaskId: null,
        title: "Build feature",
        goal: "Ship MVP",
        priority: "P9",
        status: "queued",
        assignee: null,
        createdAt: now,
        updatedAt: now
      })
    ).toThrow("Invalid Task");
  });

  it("accepts valid session/agent/event/permission payloads", () => {
    const now = new Date().toISOString();
    const session = assertSession({
      id: "session_1",
      parentSessionId: null,
      rootTaskId: "task_1",
      startedAt: now,
      endedAt: null
    });
    const agent = assertAgent({
      id: "agent_1",
      role: "commander",
      name: "CEO"
    });
    const event = assertAgentEvent({
      id: "event_1",
      sessionId: "session_1",
      taskId: "task_1",
      agentId: "agent_1",
      type: "task.created",
      payload: { hello: "world" },
      timestamp: now
    });
    const permission = assertPermissionRule({
      id: "p1",
      tool: "git",
      pattern: "git *",
      effect: "allow"
    });

    expect(session.id).toBe("session_1");
    expect(agent.role).toBe("commander");
    expect(event.type).toBe("task.created");
    expect(permission.effect).toBe("allow");
  });
});
