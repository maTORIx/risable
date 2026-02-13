import { randomUUID } from "node:crypto";
export * from "./schema";
export * from "./types";
export * from "./validation";

import type { AgentId, EventId, SessionId, TaskId } from "./types";

export const createTaskId = (): TaskId => {
  return `task_${randomUUID()}`;
};

export const createSessionId = (): SessionId => {
  return `session_${randomUUID()}`;
};

export const createAgentId = (): AgentId => {
  return `agent_${randomUUID()}`;
};

export const createEventId = (): EventId => {
  return `event_${randomUUID()}`;
};
