import { createEventId, type AgentEvent, type SessionId } from "@risable/core";
import { OllamaClient } from "@risable/agents";

type ContextCompactorStore = {
  listEventsBySession: (sessionId: string, limit?: number) => AgentEvent[];
  insertEvent: (event: AgentEvent) => AgentEvent;
};

type CompactReason = "event-threshold" | "char-threshold" | "time-threshold" | "manual";

type SessionState = {
  eventsSinceCompact: number;
  charsSinceCompact: number;
  lastCompactedAt: number;
  inFlight: boolean;
  lastSummary: string;
  lastReason: CompactReason | null;
};

export type CompactorStatus = {
  enabled: boolean;
  eventsThreshold: number;
  charsThreshold: number;
  intervalMs: number;
  eventsSinceCompact: number;
  charsSinceCompact: number;
  lastCompactedAt: string | null;
  lastReason: CompactReason | null;
  lastSummary: string;
  inFlight: boolean;
};

export class ContextCompactor {
  private readonly stateBySession = new Map<SessionId, SessionState>();

  constructor(
    private readonly store: ContextCompactorStore,
    private readonly ollama = new OllamaClient(),
    private readonly enabled = true,
    private readonly eventsThreshold = 40,
    private readonly charsThreshold = 64_800,
    private readonly intervalMs = 120_000
  ) {}

  observeEvent(event: AgentEvent): void {
    if (!this.enabled) {
      return;
    }
    if (this.isCompactionEvent(event)) {
      return;
    }
    const state = this.getStateRef(event.sessionId);
    state.eventsSinceCompact += 1;
    state.charsSinceCompact += this.estimateChars(event);

    const elapsed = Date.now() - state.lastCompactedAt;
    const reason =
      state.eventsSinceCompact >= this.eventsThreshold
        ? "event-threshold"
        : state.charsSinceCompact >= this.charsThreshold
          ? "char-threshold"
          : elapsed >= this.intervalMs && state.eventsSinceCompact > 0
            ? "time-threshold"
            : null;

    if (!reason) {
      return;
    }
    void this.compact(event.sessionId, reason);
  }

  compactNow(sessionId: SessionId): Promise<boolean> {
    return this.compact(sessionId, "manual");
  }

  getStatus(sessionId: SessionId): CompactorStatus {
    const state = this.getStateRef(sessionId);
    return {
      enabled: this.enabled,
      eventsThreshold: this.eventsThreshold,
      charsThreshold: this.charsThreshold,
      intervalMs: this.intervalMs,
      eventsSinceCompact: state.eventsSinceCompact,
      charsSinceCompact: state.charsSinceCompact,
      lastCompactedAt:
        state.lastCompactedAt > 0 ? new Date(state.lastCompactedAt).toISOString() : null,
      lastReason: state.lastReason,
      lastSummary: state.lastSummary,
      inFlight: state.inFlight
    };
  }

  private async compact(sessionId: SessionId, reason: CompactReason): Promise<boolean> {
    const state = this.getStateRef(sessionId);
    if (state.inFlight) {
      return false;
    }
    state.inFlight = true;
    try {
      const recent = this.store
        .listEventsBySession(sessionId, 100)
        .filter((event) => !this.isCompactionEvent(event))
        .reverse();
      const summary = await this.summarize(recent, state.lastSummary);
      const timestamp = new Date().toISOString();

      this.store.insertEvent({
        id: createEventId(),
        sessionId,
        taskId: null,
        agentId: null,
        type: "agent.message",
        payload: {
          source: "memory.compactor",
          reason,
          eventCount: recent.length,
          summary
        },
        timestamp
      });

      state.eventsSinceCompact = 0;
      state.charsSinceCompact = 0;
      state.lastCompactedAt = Date.now();
      state.lastReason = reason;
      state.lastSummary = summary;
      return true;
    } finally {
      state.inFlight = false;
    }
  }

  private async summarize(events: AgentEvent[], previousSummary: string): Promise<string> {
    const lines = events.slice(-40).map((event) => {
      const payload = JSON.stringify(event.payload);
      return `${event.timestamp} ${event.type} ${payload.slice(0, 240)}`;
    });
    const prompt = [
      "Summarize runtime state for a long-running coding agent system.",
      "Keep it concise and machine-actionable.",
      "Sections: progress / blockers / latest alerts / next actions.",
      previousSummary ? `Previous summary: ${previousSummary}` : "",
      "Recent events:",
      ...lines
    ]
      .filter(Boolean)
      .join("\n");

    const generated = await this.ollama.generate("supervisor", prompt);
    const text = generated.text.trim();
    return text.length > 0 ? text : "No significant update.";
  }

  private estimateChars(event: AgentEvent): number {
    return (
      event.type.length +
      event.timestamp.length +
      JSON.stringify(event.payload).length +
      (event.taskId?.length ?? 0)
    );
  }

  private isCompactionEvent(event: AgentEvent): boolean {
    if (event.type !== "agent.message") {
      return false;
    }
    return (event.payload as { source?: string }).source === "memory.compactor";
  }

  private getStateRef(sessionId: SessionId): SessionState {
    const current = this.stateBySession.get(sessionId);
    if (current) {
      return current;
    }
    const initial: SessionState = {
      eventsSinceCompact: 0,
      charsSinceCompact: 0,
      lastCompactedAt: 0,
      inFlight: false,
      lastSummary: "",
      lastReason: null
    };
    this.stateBySession.set(sessionId, initial);
    return initial;
  }
}
