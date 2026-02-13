import { create } from "zustand";

type AgentStatus = "idle" | "running" | "blocked";

type Agent = {
  id: string;
  role: string;
  status: AgentStatus;
};

type Task = {
  id: string;
  title: string;
  goal: string;
  status: string;
  priority: "P0" | "P1" | "P2";
  assignee: string | null;
  createdAt: string;
  updatedAt: string;
};

type AgentEvent = {
  id: string;
  sessionId: string;
  taskId: string | null;
  agentId: string | null;
  type: string;
  payload: Record<string, unknown>;
  timestamp: string;
};

type AgentStore = {
  agents: Agent[];
  tasks: Task[];
  activeSessionId: string | null;
  isLoadingTasks: boolean;
  loadError: string | null;
  realtimeConnected: boolean;
  scheduler: {
    running: number;
    queued: number;
    queuedByPriority: Record<"P0" | "P1" | "P2", number>;
  };
  alerts: Array<{
    id: string;
    level: "warn" | "critical";
    code: string;
    message: string;
    timestamp: string;
  }>;
  qualityGate: {
    ok: boolean;
    attempts: number;
    checks: Array<{ check: string; ok: boolean; code: number; durationMs: number }>;
  } | null;
  compactStatus: {
    enabled: boolean;
    eventsThreshold: number;
    charsThreshold: number;
    intervalMs: number;
    eventsSinceCompact: number;
    charsSinceCompact: number;
    lastCompactedAt: string | null;
    lastReason: string | null;
    inFlight: boolean;
  } | null;
  branchRunnerLast: {
    enabled: boolean;
    targetBranch: string;
    result: {
      taskId?: string;
      branch?: string | null;
      workdir?: string | null;
      committed?: boolean;
      merged?: boolean;
    } | null;
  } | null;
  timeline: AgentEvent[];
  selectedTask: Task | null;
  selectedTaskEvents: AgentEvent[];
  selectedTaskSupervisorEvents: AgentEvent[];
  setStatus: (id: string, status: AgentStatus) => void;
  loadTasks: () => Promise<void>;
  loadScheduler: () => Promise<void>;
  loadAlerts: () => Promise<void>;
  loadQualityGate: () => Promise<void>;
  loadCompactStatus: () => Promise<void>;
  triggerCompactNow: () => Promise<void>;
  loadBranchRunnerLast: () => Promise<void>;
  loadTimeline: () => Promise<void>;
  loadTaskDetail: (taskId: string) => Promise<void>;
  clearTaskDetail: () => void;
  connectRealtime: () => void;
  triggerCommanderTick: () => Promise<void>;
};

const API_BASE = import.meta.env.VITE_API_BASE ?? "http://localhost:3000";

export const useAgentStore = create<AgentStore>((set) => ({
  agents: [
    { id: "ceo-1", role: "Commander", status: "running" },
    { id: "exec-1", role: "Builder", status: "idle" },
    { id: "exec-2", role: "Tester", status: "idle" },
    { id: "supervisor-1", role: "Supervisor", status: "running" }
  ],
  tasks: [],
  activeSessionId: null,
  isLoadingTasks: false,
  loadError: null,
  realtimeConnected: false,
  scheduler: {
    running: 0,
    queued: 0,
    queuedByPriority: { P0: 0, P1: 0, P2: 0 }
  },
  alerts: [],
  qualityGate: null,
  compactStatus: null,
  branchRunnerLast: null,
  timeline: [],
  selectedTask: null,
  selectedTaskEvents: [],
  selectedTaskSupervisorEvents: [],
  setStatus: (id, status) =>
    set((state) => ({
      agents: state.agents.map((agent) =>
        agent.id === id ? { ...agent, status } : agent
      )
    })),
  loadTasks: async () => {
    set({ isLoadingTasks: true, loadError: null });
    try {
      const res = await fetch(`${API_BASE}/api/tasks`);
      if (!res.ok) {
        throw new Error(`load failed: ${res.status}`);
      }
      const payload = (await res.json()) as {
        sessionId: string;
        tasks: Task[];
      };
      set({
        activeSessionId: payload.sessionId,
        tasks: payload.tasks,
        isLoadingTasks: false
      });
    } catch (error) {
      set({
        isLoadingTasks: false,
        loadError: error instanceof Error ? error.message : "Unknown error"
      });
    }
  },
  loadScheduler: async () => {
    try {
      const res = await fetch(`${API_BASE}/api/scheduler`);
      if (!res.ok) {
        return;
      }
      const payload = (await res.json()) as AgentStore["scheduler"];
      set({ scheduler: payload });
    } catch {
      // Keep previous state on transient errors.
    }
  },
  loadAlerts: async () => {
    try {
      const res = await fetch(`${API_BASE}/api/supervisor/alerts`);
      if (!res.ok) {
        return;
      }
      const payload = (await res.json()) as {
        alerts: AgentStore["alerts"];
      };
      set({ alerts: payload.alerts });
    } catch {
      // Keep previous state on transient errors.
    }
  },
  loadQualityGate: async () => {
    try {
      const res = await fetch(`${API_BASE}/api/quality-gate/last`);
      if (!res.ok) {
        return;
      }
      const payload = (await res.json()) as {
        result: AgentStore["qualityGate"];
      };
      set({ qualityGate: payload.result });
    } catch {
      // Keep previous state on transient errors.
    }
  },
  loadCompactStatus: async () => {
    try {
      const res = await fetch(`${API_BASE}/api/compact/status`);
      if (!res.ok) {
        return;
      }
      const payload = (await res.json()) as {
        status: AgentStore["compactStatus"];
      };
      set({ compactStatus: payload.status });
    } catch {
      // Keep previous state on transient errors.
    }
  },
  triggerCompactNow: async () => {
    await fetch(`${API_BASE}/api/compact/now`, { method: "POST" });
    await useAgentStore.getState().loadCompactStatus();
  },
  loadBranchRunnerLast: async () => {
    try {
      const res = await fetch(`${API_BASE}/api/branch-runner/last`);
      if (!res.ok) {
        return;
      }
      const payload = (await res.json()) as AgentStore["branchRunnerLast"];
      set({ branchRunnerLast: payload });
    } catch {
      // Keep previous state on transient errors.
    }
  },
  loadTimeline: async () => {
    const sessionId = useAgentStore.getState().activeSessionId;
    if (!sessionId) {
      return;
    }
    try {
      const res = await fetch(`${API_BASE}/api/events?sessionId=${sessionId}&limit=120`);
      if (!res.ok) {
        return;
      }
      const payload = (await res.json()) as { events: AgentEvent[] };
      set({ timeline: payload.events });
    } catch {
      // Keep previous state on transient errors.
    }
  },
  loadTaskDetail: async (taskId: string) => {
    try {
      const res = await fetch(`${API_BASE}/api/tasks/${taskId}`);
      if (!res.ok) {
        set({
          selectedTask: null,
          selectedTaskEvents: [],
          selectedTaskSupervisorEvents: []
        });
        return;
      }
      const payload = (await res.json()) as {
        task: Task;
        events: AgentEvent[];
        supervisorEvents: AgentEvent[];
      };
      set({
        selectedTask: payload.task,
        selectedTaskEvents: payload.events,
        selectedTaskSupervisorEvents: payload.supervisorEvents
      });
    } catch {
      set({
        selectedTask: null,
        selectedTaskEvents: [],
        selectedTaskSupervisorEvents: []
      });
    }
  },
  clearTaskDetail: () => {
    set({
      selectedTask: null,
      selectedTaskEvents: [],
      selectedTaskSupervisorEvents: []
    });
  },
  connectRealtime: () => {
    const wsBase = API_BASE.replace(/^http/, "ws");
    const ws = new WebSocket(`${wsBase}/ws`);

    ws.onopen = () => {
      set({ realtimeConnected: true });
    };

    ws.onclose = () => {
      set({ realtimeConnected: false });
      setTimeout(() => {
        useAgentStore.getState().connectRealtime();
      }, 2_000);
    };

    ws.onmessage = () => {
      void useAgentStore.getState().loadTasks();
      void useAgentStore.getState().loadScheduler();
      void useAgentStore.getState().loadAlerts();
      void useAgentStore.getState().loadQualityGate();
      void useAgentStore.getState().loadCompactStatus();
      void useAgentStore.getState().loadBranchRunnerLast();
      void useAgentStore.getState().loadTimeline();
    };
  },
  triggerCommanderTick: async () => {
    await fetch(`${API_BASE}/api/commander/tick`, { method: "POST" });
    await useAgentStore.getState().loadTasks();
    await useAgentStore.getState().loadScheduler();
    await useAgentStore.getState().loadAlerts();
    await useAgentStore.getState().loadQualityGate();
    await useAgentStore.getState().loadCompactStatus();
    await useAgentStore.getState().loadBranchRunnerLast();
    await useAgentStore.getState().loadTimeline();
  }
}));
