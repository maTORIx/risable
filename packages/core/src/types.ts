export const AGENT_ROLES = ["commander", "executor", "supervisor"] as const;
export const TASK_STATUS = ["queued", "running", "succeeded", "failed", "cancelled"] as const;
export const EVENT_TYPES = [
  "session.started",
  "task.created",
  "task.updated",
  "tool.executed",
  "agent.message",
  "session.finished"
] as const;
export const PERMISSION_EFFECTS = ["allow", "ask", "deny"] as const;

export type AgentRole = (typeof AGENT_ROLES)[number];
export type TaskStatus = (typeof TASK_STATUS)[number];
export type EventType = (typeof EVENT_TYPES)[number];
export type PermissionEffect = (typeof PERMISSION_EFFECTS)[number];

export type TaskId = `task_${string}`;
export type SessionId = `session_${string}`;
export type AgentId = `agent_${string}`;
export type EventId = `event_${string}`;

export type Agent = {
  id: AgentId;
  role: AgentRole;
  name: string;
};

export type Session = {
  id: SessionId;
  parentSessionId: SessionId | null;
  rootTaskId: TaskId | null;
  startedAt: string;
  endedAt: string | null;
};

export type Task = {
  id: TaskId;
  sessionId: SessionId;
  parentTaskId: TaskId | null;
  title: string;
  goal: string;
  priority: "P0" | "P1" | "P2";
  status: TaskStatus;
  assignee: AgentId | null;
  createdAt: string;
  updatedAt: string;
};

export type AgentEvent = {
  id: EventId;
  sessionId: SessionId;
  taskId: TaskId | null;
  agentId: AgentId | null;
  type: EventType;
  payload: Record<string, unknown>;
  timestamp: string;
};

export type PermissionRule = {
  id: string;
  tool: string;
  pattern: string;
  effect: PermissionEffect;
};
