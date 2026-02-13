import {
  createEventId,
  createTaskId,
  type AgentEvent,
  type AgentId,
  type SessionId,
  type Task,
  type TaskId
} from "@risable/core";
import { OllamaClient } from "./ollama";

export type CommanderStore = {
  upsertTask: (task: Task) => void;
  insertEvent: (event: AgentEvent) => void;
};

export type CommanderTickInput = {
  sessionId: SessionId;
  parentTaskId: TaskId;
  commanderAgentId: AgentId;
  objective: string;
};

const parsePlanLines = (raw: string): string[] => {
  const lines = raw
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => line.replace(/^[-*0-9.]+\s*/, ""))
    .filter((line) => line.length > 8);

  if (lines.length > 0) {
    return lines.slice(0, 3);
  }

  return [
    "Stabilize baseline execution loop for the active objective",
    "Add tests around newly touched runtime paths",
    "Document decisions and next optimization points"
  ];
};

export class CommanderRunner {
  constructor(
    private readonly store: CommanderStore,
    private readonly ollama = new OllamaClient()
  ) {}

  async tick(input: CommanderTickInput): Promise<Task[]> {
    const now = new Date().toISOString();
    const plan = await this.ollama.generate(
      "commander",
      [
        "You are a commander agent.",
        "Break down the objective into up to 3 concrete implementation tasks.",
        "Output plain bullet lines only.",
        `Objective: ${input.objective}`
      ].join("\n")
    );
    const lines = parsePlanLines(plan.text);

    const created: Task[] = lines.map((line, index) => {
      const task: Task = {
        id: createTaskId(),
        sessionId: input.sessionId,
        parentTaskId: input.parentTaskId,
        title: line,
        goal: line,
        priority: index === 0 ? "P0" : "P1",
        status: "queued",
        assignee: null,
        createdAt: now,
        updatedAt: now
      };
      this.store.upsertTask(task);
      this.store.insertEvent({
        id: createEventId(),
        sessionId: input.sessionId,
        taskId: task.id,
        agentId: input.commanderAgentId,
        type: "task.created",
        payload: { source: "commander.tick", model: plan.model, line },
        timestamp: now
      });
      return task;
    });

    return created;
  }
}
