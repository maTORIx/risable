import {
  AGENT_ROLES,
  EVENT_TYPES,
  PERMISSION_EFFECTS,
  TASK_STATUS
} from "./types";

export type JsonSchema = Record<string, unknown>;

export const agentSchema: JsonSchema = {
  type: "object",
  additionalProperties: false,
  required: ["id", "role", "name"],
  properties: {
    id: { type: "string", pattern: "^agent_.+" },
    role: { type: "string", enum: [...AGENT_ROLES] },
    name: { type: "string", minLength: 1 }
  }
};

export const sessionSchema: JsonSchema = {
  type: "object",
  additionalProperties: false,
  required: ["id", "parentSessionId", "rootTaskId", "startedAt", "endedAt"],
  properties: {
    id: { type: "string", pattern: "^session_.+" },
    parentSessionId: {
      anyOf: [{ type: "null" }, { type: "string", pattern: "^session_.+" }]
    },
    rootTaskId: {
      anyOf: [{ type: "null" }, { type: "string", pattern: "^task_.+" }]
    },
    startedAt: { type: "string", format: "date-time" },
    endedAt: { anyOf: [{ type: "null" }, { type: "string", format: "date-time" }] }
  }
};

export const taskSchema: JsonSchema = {
  type: "object",
  additionalProperties: false,
  required: [
    "id",
    "sessionId",
    "parentTaskId",
    "title",
    "goal",
    "priority",
    "status",
    "assignee",
    "createdAt",
    "updatedAt"
  ],
  properties: {
    id: { type: "string", pattern: "^task_.+" },
    sessionId: { type: "string", pattern: "^session_.+" },
    parentTaskId: {
      anyOf: [{ type: "null" }, { type: "string", pattern: "^task_.+" }]
    },
    title: { type: "string", minLength: 1 },
    goal: { type: "string", minLength: 1 },
    priority: { type: "string", enum: ["P0", "P1", "P2"] },
    status: { type: "string", enum: [...TASK_STATUS] },
    assignee: {
      anyOf: [{ type: "null" }, { type: "string", pattern: "^agent_.+" }]
    },
    createdAt: { type: "string", format: "date-time" },
    updatedAt: { type: "string", format: "date-time" }
  }
};

export const agentEventSchema: JsonSchema = {
  type: "object",
  additionalProperties: false,
  required: ["id", "sessionId", "taskId", "agentId", "type", "payload", "timestamp"],
  properties: {
    id: { type: "string", pattern: "^event_.+" },
    sessionId: { type: "string", pattern: "^session_.+" },
    taskId: {
      anyOf: [{ type: "null" }, { type: "string", pattern: "^task_.+" }]
    },
    agentId: {
      anyOf: [{ type: "null" }, { type: "string", pattern: "^agent_.+" }]
    },
    type: { type: "string", enum: [...EVENT_TYPES] },
    payload: { type: "object" },
    timestamp: { type: "string", format: "date-time" }
  }
};

export const permissionRuleSchema: JsonSchema = {
  type: "object",
  additionalProperties: false,
  required: ["id", "tool", "pattern", "effect"],
  properties: {
    id: { type: "string", minLength: 1 },
    tool: { type: "string", minLength: 1 },
    pattern: { type: "string", minLength: 1 },
    effect: { type: "string", enum: [...PERMISSION_EFFECTS] }
  }
};
