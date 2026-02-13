import {
  createAgentId,
  createEventId,
  createSessionId,
  createTaskId,
  type AgentEvent,
  type Task
} from "@risable/core";
import { CommanderRunner } from "@risable/agents";
import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { RisableDb } from "./persistence/db";
import { ContextCompactor } from "./runtime/context-compactor";
import { GitBranchRunner } from "./runtime/git-branch-runner";
import { QualityGate, type QualityGateResult } from "./runtime/quality-gate";
import { TaskScheduler } from "./runtime/scheduler";
import { SupervisorEngine } from "./runtime/supervisor";

const PORT = Number(process.env.PORT ?? 3000);
const dbPath = process.env.RISABLE_DB_PATH ?? "data/risable.sqlite";
const AUTO_TICK_INTERVAL_MS = Number(process.env.AUTO_TICK_INTERVAL_MS ?? "30000");
const COMPACTOR_ENABLED = process.env.COMPACTOR_ENABLED !== "0";
const COMPACTOR_EVENTS_THRESHOLD = Number(process.env.COMPACTOR_EVENTS_THRESHOLD ?? "40");
const COMPACTOR_CHARS_THRESHOLD = Number(process.env.COMPACTOR_CHARS_THRESHOLD ?? "64800");
const COMPACTOR_INTERVAL_MS = Number(process.env.COMPACTOR_INTERVAL_MS ?? "120000");
const GIT_BRANCH_MODE = process.env.GIT_BRANCH_MODE !== "0";
const TARGET_BRANCH = process.env.RISABLE_TARGET_BRANCH ?? "main";
const repoRoot = resolve(import.meta.dir, "../../..");

mkdirSync(dirname(dbPath), { recursive: true });
const db = new RisableDb(dbPath);
db.init();

const JSON_HEADERS = {
  "content-type": "application/json; charset=utf-8",
  "access-control-allow-origin": "*"
};

const now = new Date().toISOString();
const bootstrapSessionId = createSessionId();
const bootstrapTaskId = createTaskId();
const commanderAgentId = createAgentId();
const supervisorAgentId = createAgentId();
const executorAgentIds = [createAgentId(), createAgentId()];

const qualityGate = new QualityGate();
const branchRunner = new GitBranchRunner(repoRoot, TARGET_BRANCH, GIT_BRANCH_MODE);
const compactor = new ContextCompactor(
  {
    listEventsBySession: (sessionId, limit) => db.listEventsBySession(sessionId, limit),
    insertEvent: (event) => db.insertEvent(event)
  },
  undefined,
  COMPACTOR_ENABLED,
  COMPACTOR_EVENTS_THRESHOLD,
  COMPACTOR_CHARS_THRESHOLD,
  COMPACTOR_INTERVAL_MS
);

let lastQualityGateResult: QualityGateResult | null = null;
let lastBranchRun: Record<string, unknown> | null = null;
let isTickRunning = false;

const insertEvent = (event: AgentEvent): AgentEvent => {
  const inserted = db.insertEvent(event);
  compactor.observeEvent(inserted);
  return inserted;
};

const broadcast = (payload: Record<string, unknown>) => {
  server.publish("events", JSON.stringify(payload));
};

const supervisor = new SupervisorEngine(
  {
    insertEvent: (event) => insertEvent(event)
  },
  bootstrapSessionId
);

const commander = new CommanderRunner({
  upsertTask: (task) => db.upsertTask(task),
  insertEvent: (event) => insertEvent(event)
});

db.upsertSession({
  id: bootstrapSessionId,
  parentSessionId: null,
  rootTaskId: bootstrapTaskId,
  startedAt: now,
  endedAt: null
});
db.upsertTask({
  id: bootstrapTaskId,
  sessionId: bootstrapSessionId,
  parentTaskId: null,
  title: "Bootstrap runtime",
  goal: "Start server and emit baseline state",
  priority: "P0",
  status: "running",
  assignee: commanderAgentId,
  createdAt: now,
  updatedAt: now
});
insertEvent({
  id: createEventId(),
  sessionId: bootstrapSessionId,
  taskId: bootstrapTaskId,
  agentId: commanderAgentId,
  type: "session.started",
  payload: { source: "server-start" },
  timestamp: now
});

const scheduler = new TaskScheduler(
  {
    getTaskById: (taskId) => db.getTaskById(taskId),
    upsertTask: (task) => db.upsertTask(task),
    insertEvent: (event) => insertEvent(event)
  },
  async (task) => {
    const branchRun = branchRunner.runTask(task, qualityGate);
    lastQualityGateResult = branchRun.gate;
    lastBranchRun = {
      taskId: task.id,
      branch: branchRun.branch,
      workdir: branchRun.workdir,
      committed: branchRun.committed,
      merged: branchRun.merged,
      mergeOutput: branchRun.mergeOutput
    };

    insertEvent({
      id: createEventId(),
      sessionId: task.sessionId,
      taskId: task.id,
      agentId: null,
      type: "tool.executed",
      payload: {
        tool: "quality-gate",
        ok: branchRun.gate.ok,
        attempts: branchRun.gate.attempts,
        checks: branchRun.gate.checks.map((check) => ({
          check: check.check,
          ok: check.ok,
          code: check.code,
          durationMs: check.durationMs
        }))
      },
      timestamp: new Date().toISOString()
    });

    insertEvent({
      id: createEventId(),
      sessionId: task.sessionId,
      taskId: task.id,
      agentId: null,
      type: "agent.message",
      payload: {
        source: "git.branch-runner",
        branch: branchRun.branch,
        workdir: branchRun.workdir,
        committed: branchRun.committed,
        merged: branchRun.merged,
        mergeOutput: branchRun.mergeOutput
      },
      timestamp: new Date().toISOString()
    });

    if (!branchRun.gate.ok) {
      throw new Error(`quality gate failed after ${branchRun.gate.attempts} attempts`);
    }

    await new Promise((resolveDelay) => setTimeout(resolveDelay, 100));
    insertEvent({
      id: createEventId(),
      sessionId: task.sessionId,
      taskId: task.id,
      agentId: null,
      type: "agent.message",
      payload: {
        phase: "executor.simulated",
        title: task.title
      },
      timestamp: new Date().toISOString()
    });
  },
  {
    onTaskStarted: (task) => {
      supervisor.observeTaskStarted();
      broadcast({ type: "task.updated", taskId: task.id, status: "running" });
    },
    onTaskFinished: (task) => {
      supervisor.observeTaskFinished(task);
      broadcast({ type: "task.updated", taskId: task.id, status: task.status });
    }
  },
  4
);

const runCommanderTick = async (source: "startup" | "manual" | "auto"): Promise<Task[]> => {
  if (isTickRunning) {
    return [];
  }
  isTickRunning = true;
  try {
    const created = await commander.tick({
      sessionId: bootstrapSessionId,
      parentTaskId: bootstrapTaskId,
      commanderAgentId,
      objective: "Improve risable runtime and Web UI reliability"
    });

    insertEvent({
      id: createEventId(),
      sessionId: bootstrapSessionId,
      taskId: bootstrapTaskId,
      agentId: supervisorAgentId,
      type: "agent.message",
      payload: {
        source,
        createdTaskCount: created.length
      },
      timestamp: new Date().toISOString()
    });

    for (let i = 0; i < created.length; i += 1) {
      const task = created[i]!;
      const assignee = executorAgentIds[i % executorAgentIds.length]!;
      const assignedTask: Task = {
        ...task,
        assignee,
        updatedAt: new Date().toISOString()
      };
      db.upsertTask(assignedTask);
      insertEvent({
        id: createEventId(),
        sessionId: assignedTask.sessionId,
        taskId: assignedTask.id,
        agentId: supervisorAgentId,
        type: "task.updated",
        payload: {
          assignee
        },
        timestamp: assignedTask.updatedAt
      });

      broadcast({
        type: "task.created",
        task: assignedTask
      });
      scheduler.enqueue(assignedTask.id, assignedTask.priority);
    }

    supervisor.observeScheduler(scheduler.getSnapshot());
    return created;
  } finally {
    isTickRunning = false;
  }
};

const server = Bun.serve({
  port: PORT,
  fetch(req, serverInstance) {
    const url = new URL(req.url);
    const taskDetailMatch = url.pathname.match(/^\/api\/tasks\/(task_.+)$/);

    if (url.pathname === "/health") {
      return new Response(
        JSON.stringify({
          ok: true,
          sessionId: bootstrapSessionId,
          taskCount: db.listTaskTree(bootstrapSessionId).length
        }),
        { headers: JSON_HEADERS }
      );
    }

    if (url.pathname === "/api/tasks") {
      return new Response(
        JSON.stringify({
          sessionId: bootstrapSessionId,
          tasks: db.listTaskTree(bootstrapSessionId)
        }),
        { headers: JSON_HEADERS }
      );
    }

    if (taskDetailMatch) {
      const taskId = taskDetailMatch[1];
      const task = db.getTaskById(taskId);
      if (!task) {
        return new Response(JSON.stringify({ error: "task not found" }), {
          status: 404,
          headers: JSON_HEADERS
        });
      }
      const sessionSupervisorEvents = db
        .listEventsBySession(task.sessionId, 300)
        .filter((event) => {
          if (event.type !== "agent.message") {
            return false;
          }
          const source = (event.payload as { source?: string }).source;
          return source === "supervisor";
        })
        .slice(0, 40);
      return new Response(
        JSON.stringify({
          task,
          events: db.listEventsByTask(task.id, 200),
          supervisorEvents: sessionSupervisorEvents
        }),
        { headers: JSON_HEADERS }
      );
    }

    if (url.pathname === "/api/events") {
      const sessionId = url.searchParams.get("sessionId");
      const taskId = url.searchParams.get("taskId");
      const limit = Number(url.searchParams.get("limit") ?? "200");
      const safeLimit = Number.isFinite(limit) ? Math.max(1, Math.min(limit, 500)) : 200;

      const events = taskId
        ? db.listEventsByTask(taskId, safeLimit)
        : db.listEventsBySession(sessionId ?? bootstrapSessionId, safeLimit);

      return new Response(JSON.stringify({ events }), {
        headers: JSON_HEADERS
      });
    }

    if (url.pathname === "/api/scheduler") {
      const snapshot = scheduler.getSnapshot();
      supervisor.observeScheduler(snapshot);
      return new Response(JSON.stringify(snapshot), {
        headers: JSON_HEADERS
      });
    }

    if (url.pathname === "/api/quality-gate/last") {
      return new Response(JSON.stringify({ result: lastQualityGateResult }), {
        headers: JSON_HEADERS
      });
    }

    if (url.pathname === "/api/compact/status") {
      return new Response(
        JSON.stringify({
          sessionId: bootstrapSessionId,
          status: compactor.getStatus(bootstrapSessionId)
        }),
        { headers: JSON_HEADERS }
      );
    }

    if (req.method === "POST" && url.pathname === "/api/compact/now") {
      return compactor.compactNow(bootstrapSessionId).then((ok) => {
        return new Response(JSON.stringify({ ok }), { headers: JSON_HEADERS });
      });
    }

    if (url.pathname === "/api/branch-runner/last") {
      return new Response(
        JSON.stringify({
          enabled: GIT_BRANCH_MODE,
          targetBranch: TARGET_BRANCH,
          result: lastBranchRun
        }),
        { headers: JSON_HEADERS }
      );
    }

    if (url.pathname === "/api/supervisor/alerts") {
      return new Response(JSON.stringify({ alerts: supervisor.getRecentAlerts() }), {
        headers: JSON_HEADERS
      });
    }

    if (req.method === "POST" && url.pathname === "/api/commander/tick") {
      return runCommanderTick("manual").then((created) => {
        return new Response(JSON.stringify({ ok: true, created: created.length }), {
          headers: JSON_HEADERS
        });
      });
    }

    if (req.method === "OPTIONS") {
      return new Response(null, {
        status: 204,
        headers: {
          "access-control-allow-origin": "*",
          "access-control-allow-methods": "GET,POST,OPTIONS",
          "access-control-allow-headers": "content-type"
        }
      });
    }

    if (url.pathname === "/ws") {
      const upgraded = serverInstance.upgrade(req);
      if (upgraded) {
        return;
      }
      return new Response("WebSocket upgrade failed", { status: 400 });
    }

    return new Response("risable server");
  },
  websocket: {
    open(ws) {
      ws.subscribe("events");
      ws.send(
        JSON.stringify({
          type: "session.ready",
          sessionId: bootstrapSessionId
        })
      );
    },
    message(ws, message) {
      if (String(message) === "tick") {
        void runCommanderTick("manual");
        ws.send(JSON.stringify({ type: "tick.accepted" }));
        return;
      }
      ws.send(JSON.stringify({ type: "echo", payload: String(message) }));
    }
  }
});

void runCommanderTick("startup");
if (AUTO_TICK_INTERVAL_MS > 0) {
  setInterval(() => {
    void runCommanderTick("auto");
  }, AUTO_TICK_INTERVAL_MS);
}

console.log(`Server listening on http://localhost:${server.port}`);
