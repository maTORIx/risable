import { createEventId, type AgentEvent, type SessionId, type Task } from "@risable/core";
import type { SchedulerSnapshot } from "./scheduler";

export type SupervisorStore = {
  insertEvent: (event: AgentEvent) => AgentEvent;
};

export type SupervisorAlert = {
  id: string;
  level: "warn" | "critical";
  code: "repeated_failures" | "queue_pressure" | "stalled_execution";
  message: string;
  timestamp: string;
};

type Status = Task["status"];

export class SupervisorEngine {
  private readonly recentStatuses: Status[] = [];
  private readonly alerts: SupervisorAlert[] = [];
  private lastProgressAt = Date.now();

  constructor(
    private readonly store: SupervisorStore,
    private readonly sessionId: SessionId
  ) {}

  observeTaskFinished(task: Task): void {
    this.recentStatuses.push(task.status);
    if (this.recentStatuses.length > 20) {
      this.recentStatuses.shift();
    }
    this.lastProgressAt = Date.now();

    const recentFailures = this.recentStatuses
      .slice(-5)
      .filter((status) => status === "failed").length;
    if (recentFailures >= 3) {
      this.raiseAlert({
        level: "critical",
        code: "repeated_failures",
        message: `Recent failure burst detected (${recentFailures}/5)`
      });
    }
  }

  observeTaskStarted(): void {
    this.lastProgressAt = Date.now();
  }

  observeScheduler(snapshot: SchedulerSnapshot): void {
    if (snapshot.queued > 12) {
      this.raiseAlert({
        level: "warn",
        code: "queue_pressure",
        message: `Queue pressure high: queued=${snapshot.queued}`
      });
    }

    if (snapshot.running > 0 && Date.now() - this.lastProgressAt > 30_000) {
      this.raiseAlert({
        level: "critical",
        code: "stalled_execution",
        message: "Execution appears stalled for over 30s"
      });
    }
  }

  getRecentAlerts(limit = 30): SupervisorAlert[] {
    return this.alerts.slice(-limit).reverse();
  }

  private raiseAlert(input: Omit<SupervisorAlert, "id" | "timestamp">): void {
    const timestamp = new Date().toISOString();
    const id = `alert_${crypto.randomUUID()}`;
    const alert: SupervisorAlert = {
      id,
      timestamp,
      ...input
    };
    this.alerts.push(alert);
    if (this.alerts.length > 200) {
      this.alerts.shift();
    }

    this.store.insertEvent({
      id: createEventId(),
      sessionId: this.sessionId,
      taskId: null,
      agentId: null,
      type: "agent.message",
      payload: {
        source: "supervisor",
        alert
      },
      timestamp
    });
  }
}
