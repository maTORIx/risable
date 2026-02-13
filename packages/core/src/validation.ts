import Ajv from "ajv";
import addFormats from "ajv-formats";
import {
  agentEventSchema,
  agentSchema,
  permissionRuleSchema,
  sessionSchema,
  taskSchema
} from "./schema";
import type { Agent, AgentEvent, PermissionRule, Session, Task } from "./types";

const ajv = new Ajv({ allErrors: true });
addFormats(ajv);

const validateAgent = ajv.compile<Agent>(agentSchema);
const validateSession = ajv.compile<Session>(sessionSchema);
const validateTask = ajv.compile<Task>(taskSchema);
const validateAgentEvent = ajv.compile<AgentEvent>(agentEventSchema);
const validatePermissionRule = ajv.compile<PermissionRule>(permissionRuleSchema);

const formatErrors = (errors: unknown): string => {
  return JSON.stringify(errors ?? []);
};

export const assertAgent = (input: unknown): Agent => {
  if (!validateAgent(input)) {
    throw new Error(`Invalid Agent: ${formatErrors(validateAgent.errors)}`);
  }
  return input as any;
};

export const assertSession = (input: unknown): Session => {
  if (!validateSession(input)) {
    throw new Error(`Invalid Session: ${formatErrors(validateSession.errors)}`);
  }
  return input as any;
};

export const assertTask = (input: unknown): Task => {
  if (!validateTask(input)) {
    throw new Error(`Invalid Task: ${formatErrors(validateTask.errors)}`);
  }
  return input as any;
};

export const assertAgentEvent = (input: unknown): AgentEvent => {
  if (!validateAgentEvent(input)) {
    throw new Error(`Invalid AgentEvent: ${formatErrors(validateAgentEvent.errors)}`);
  }
  return input as any;
};

export const assertPermissionRule = (input: unknown): PermissionRule => {
  if (!validatePermissionRule(input)) {
    throw new Error(
      `Invalid PermissionRule: ${formatErrors(validatePermissionRule.errors)}`
    );
  }
  return input as any;
};
