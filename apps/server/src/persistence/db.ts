import { Database } from "bun:sqlite";
import type { AgentEvent, Session, Task } from "@risable/core";
import { assertAgentEvent, assertSession, assertTask } from "@risable/core";

export type AuditRecord = {
  id: string;
  sessionId: string | null;
  actor: string;
  action: string;
  target: string | null;
  detail: Record<string, unknown>;
  timestamp: string;
};

export class RisableDb {
  private readonly db: Database;

  constructor(filename = "data/risable.sqlite") {
    this.db = new Database(filename, { create: true, strict: true });
  }

  init(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS sessions (
        id TEXT PRIMARY KEY,
        parent_session_id TEXT,
        root_task_id TEXT,
        started_at TEXT NOT NULL,
        ended_at TEXT
      );

      CREATE TABLE IF NOT EXISTS tasks (
        id TEXT PRIMARY KEY,
        session_id TEXT NOT NULL,
        parent_task_id TEXT,
        title TEXT NOT NULL,
        goal TEXT NOT NULL,
        priority TEXT NOT NULL,
        status TEXT NOT NULL,
        assignee TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_tasks_session ON tasks(session_id);
      CREATE INDEX IF NOT EXISTS idx_tasks_parent ON tasks(parent_task_id);

      CREATE TABLE IF NOT EXISTS events (
        id TEXT PRIMARY KEY,
        session_id TEXT NOT NULL,
        task_id TEXT,
        agent_id TEXT,
        type TEXT NOT NULL,
        payload_json TEXT NOT NULL,
        timestamp TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_events_session ON events(session_id);
      CREATE INDEX IF NOT EXISTS idx_events_timestamp ON events(timestamp);

      CREATE TABLE IF NOT EXISTS audit_logs (
        id TEXT PRIMARY KEY,
        session_id TEXT,
        actor TEXT NOT NULL,
        action TEXT NOT NULL,
        target TEXT,
        detail_json TEXT NOT NULL,
        timestamp TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_audit_session ON audit_logs(session_id);
    `);
  }

  close(): void {
    this.db.close();
  }

  upsertSession(input: unknown): Session {
    const session = assertSession(input);
    this.db
      .query(
        `
        INSERT INTO sessions (id, parent_session_id, root_task_id, started_at, ended_at)
        VALUES (?1, ?2, ?3, ?4, ?5)
        ON CONFLICT(id) DO UPDATE SET
          parent_session_id=excluded.parent_session_id,
          root_task_id=excluded.root_task_id,
          started_at=excluded.started_at,
          ended_at=excluded.ended_at
      `
      )
      .run(
        session.id,
        session.parentSessionId,
        session.rootTaskId,
        session.startedAt,
        session.endedAt
      );
    return session;
  }

  upsertTask(input: unknown): Task {
    const task = assertTask(input);
    this.db
      .query(
        `
        INSERT INTO tasks (
          id, session_id, parent_task_id, title, goal, priority, status, assignee, created_at, updated_at
        )
        VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)
        ON CONFLICT(id) DO UPDATE SET
          session_id=excluded.session_id,
          parent_task_id=excluded.parent_task_id,
          title=excluded.title,
          goal=excluded.goal,
          priority=excluded.priority,
          status=excluded.status,
          assignee=excluded.assignee,
          created_at=excluded.created_at,
          updated_at=excluded.updated_at
      `
      )
      .run(
        task.id,
        task.sessionId,
        task.parentTaskId,
        task.title,
        task.goal,
        task.priority,
        task.status,
        task.assignee,
        task.createdAt,
        task.updatedAt
      );
    return task;
  }

  insertEvent(input: unknown): AgentEvent {
    const event = assertAgentEvent(input);
    this.db
      .query(
        `
      INSERT INTO events (id, session_id, task_id, agent_id, type, payload_json, timestamp)
      VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)
    `
      )
      .run(
        event.id,
        event.sessionId,
        event.taskId,
        event.agentId,
        event.type,
        JSON.stringify(event.payload),
        event.timestamp
      );
    return event;
  }

  insertAudit(record: AuditRecord): AuditRecord {
    this.db
      .query(
        `
      INSERT INTO audit_logs (id, session_id, actor, action, target, detail_json, timestamp)
      VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)
    `
      )
      .run(
        record.id,
        record.sessionId,
        record.actor,
        record.action,
        record.target,
        JSON.stringify(record.detail),
        record.timestamp
      );
    return record;
  }

  listTaskTree(sessionId: string): Task[] {
    const rows = this.db
      .query(
        `
      SELECT
        id,
        session_id AS sessionId,
        parent_task_id AS parentTaskId,
        title,
        goal,
        priority,
        status,
        assignee,
        created_at AS createdAt,
        updated_at AS updatedAt
      FROM tasks
      WHERE session_id = ?1
      ORDER BY created_at ASC
    `
      )
      .all(sessionId) as Task[];

    return rows.map((row) => assertTask(row));
  }

  getTaskById(taskId: string): Task | null {
    const row = this.db
      .query(
        `
      SELECT
        id,
        session_id AS sessionId,
        parent_task_id AS parentTaskId,
        title,
        goal,
        priority,
        status,
        assignee,
        created_at AS createdAt,
        updated_at AS updatedAt
      FROM tasks
      WHERE id = ?1
      LIMIT 1
    `
      )
      .get(taskId) as Task | null;

    if (!row) {
      return null;
    }
    return assertTask(row);
  }

  listEventsBySession(sessionId: string, limit = 200): AgentEvent[] {
    const rows = this.db
      .query(
        `
      SELECT
        id,
        session_id AS sessionId,
        task_id AS taskId,
        agent_id AS agentId,
        type,
        payload_json AS payloadJson,
        timestamp
      FROM events
      WHERE session_id = ?1
      ORDER BY timestamp DESC
      LIMIT ?2
    `
      )
      .all(sessionId, limit) as Array<{
      id: string;
      sessionId: string;
      taskId: string | null;
      agentId: string | null;
      type: AgentEvent["type"];
      payloadJson: string;
      timestamp: string;
    }>;

    return rows.map((row) =>
      assertAgentEvent({
        id: row.id,
        sessionId: row.sessionId,
        taskId: row.taskId,
        agentId: row.agentId,
        type: row.type,
        payload: JSON.parse(row.payloadJson),
        timestamp: row.timestamp
      })
    );
  }

  listEventsByTask(taskId: string, limit = 200): AgentEvent[] {
    const rows = this.db
      .query(
        `
      SELECT
        id,
        session_id AS sessionId,
        task_id AS taskId,
        agent_id AS agentId,
        type,
        payload_json AS payloadJson,
        timestamp
      FROM events
      WHERE task_id = ?1
      ORDER BY timestamp DESC
      LIMIT ?2
    `
      )
      .all(taskId, limit) as Array<{
      id: string;
      sessionId: string;
      taskId: string | null;
      agentId: string | null;
      type: AgentEvent["type"];
      payloadJson: string;
      timestamp: string;
    }>;

    return rows.map((row) =>
      assertAgentEvent({
        id: row.id,
        sessionId: row.sessionId,
        taskId: row.taskId,
        agentId: row.agentId,
        type: row.type,
        payload: JSON.parse(row.payloadJson),
        timestamp: row.timestamp
      })
    );
  }
}
