import { useEffect } from "preact/hooks";
import { styled } from "goober";
import { Bot, ShieldCheck } from "lucide-preact";
import { Link, Route, Switch } from "wouter-preact";
import { useAgentStore } from "./store";

const Container = styled("main")`
  padding: 2rem;
  max-width: 960px;
  margin: 0 auto;
`;

const Card = styled("section")`
  background: rgba(255, 255, 255, 0.75);
  border: 1px solid rgba(17, 24, 39, 0.08);
  border-radius: 16px;
  padding: 1rem;
  backdrop-filter: blur(6px);
`;

const Row = styled("div")`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
  padding: 0.5rem 0;
  border-bottom: 1px dashed rgba(17, 24, 39, 0.15);

  &:last-child {
    border-bottom: 0;
  }
`;

const Nav = styled("nav")`
  display: flex;
  gap: 1rem;
  margin-bottom: 1rem;
`;

const Button = styled("button")`
  border: 0;
  background: #111827;
  color: #fff;
  border-radius: 10px;
  padding: 0.55rem 0.8rem;
  cursor: pointer;
`;

const Meta = styled("code")`
  display: inline-block;
  padding: 0.15rem 0.4rem;
  border-radius: 8px;
  background: rgba(17, 24, 39, 0.08);
`;

function Dashboard() {
  const agents = useAgentStore((state) => state.agents);
  const tasks = useAgentStore((state) => state.tasks);
  const activeSessionId = useAgentStore((state) => state.activeSessionId);
  const isLoadingTasks = useAgentStore((state) => state.isLoadingTasks);
  const loadError = useAgentStore((state) => state.loadError);
  const realtimeConnected = useAgentStore((state) => state.realtimeConnected);
  const scheduler = useAgentStore((state) => state.scheduler);
  const qualityGate = useAgentStore((state) => state.qualityGate);
  const compactStatus = useAgentStore((state) => state.compactStatus);
  const branchRunnerLast = useAgentStore((state) => state.branchRunnerLast);
  const loadTasks = useAgentStore((state) => state.loadTasks);
  const loadScheduler = useAgentStore((state) => state.loadScheduler);
  const loadQualityGate = useAgentStore((state) => state.loadQualityGate);
  const loadCompactStatus = useAgentStore((state) => state.loadCompactStatus);
  const loadBranchRunnerLast = useAgentStore((state) => state.loadBranchRunnerLast);
  const timeline = useAgentStore((state) => state.timeline);
  const loadTimeline = useAgentStore((state) => state.loadTimeline);
  const connectRealtime = useAgentStore((state) => state.connectRealtime);
  const triggerCommanderTick = useAgentStore((state) => state.triggerCommanderTick);
  const triggerCompactNow = useAgentStore((state) => state.triggerCompactNow);

  useEffect(() => {
    void loadTasks();
    void loadScheduler();
    void loadQualityGate();
    void loadCompactStatus();
    void loadBranchRunnerLast();
    void loadTimeline();
    connectRealtime();
  }, [
    connectRealtime,
    loadBranchRunnerLast,
    loadCompactStatus,
    loadQualityGate,
    loadScheduler,
    loadTasks,
    loadTimeline
  ]);

  useEffect(() => {
    if (activeSessionId) {
      void loadTimeline();
    }
  }, [activeSessionId, loadTimeline]);

  return (
    <>
      <Card>
        <h2>Agent Status</h2>
        {agents.map((agent) => (
          <Row key={agent.id}>
            <span>
              <Bot size={16} /> {agent.role} ({agent.id})
            </span>
            <strong>{agent.status}</strong>
          </Row>
        ))}
      </Card>
      <Card>
        <h2>Task Tree</h2>
        <p>Session: {activeSessionId ?? "-"}</p>
        <p>Realtime: {realtimeConnected ? "connected" : "disconnected"}</p>
        <p>
          Scheduler: running={scheduler.running} queued={scheduler.queued} (P0:
          {scheduler.queuedByPriority.P0} / P1:{scheduler.queuedByPriority.P1} / P2:
          {scheduler.queuedByPriority.P2})
        </p>
        <p>
          Quality Gate:{" "}
          {qualityGate
            ? `${qualityGate.ok ? "pass" : "fail"} / attempts=${qualityGate.attempts}`
            : "no data"}
        </p>
        <p>
          Compact:{" "}
          {compactStatus
            ? `${compactStatus.enabled ? "on" : "off"} / since=${
                compactStatus.eventsSinceCompact
              } events / every ${Math.round(compactStatus.intervalMs / 1000)}s`
            : "no data"}
        </p>
        <p>
          Branch Runner:{" "}
          {branchRunnerLast
            ? `${branchRunnerLast.enabled ? "on" : "off"} -> ${
                branchRunnerLast.targetBranch
              }`
            : "no data"}
        </p>
        <Button onClick={() => void triggerCommanderTick()}>
          Trigger Commander Tick
        </Button>
        <Button onClick={() => void triggerCompactNow()}>Compact Now</Button>
        {isLoadingTasks && <p>Loading tasks...</p>}
        {loadError && <p>Failed to load tasks: {loadError}</p>}
        {!isLoadingTasks &&
          !loadError &&
          tasks.map((task) => (
            <Row key={task.id}>
              <span>
                <Link href={`/tasks/${task.id}`}>{task.title}</Link> ({task.id})
              </span>
              <strong>
                {task.priority} / {task.status}
              </strong>
            </Row>
          ))}
      </Card>
      <Card>
        <h2>Session Timeline</h2>
        {timeline.slice(0, 20).map((event) => (
          <Row key={event.id}>
            <span>
              <Meta>{event.type}</Meta> {event.taskId ?? "-"}
            </span>
            <strong>{new Date(event.timestamp).toLocaleTimeString()}</strong>
          </Row>
        ))}
      </Card>
    </>
  );
}

function Supervisor() {
  const alerts = useAgentStore((state) => state.alerts);
  const loadAlerts = useAgentStore((state) => state.loadAlerts);

  useEffect(() => {
    void loadAlerts();
  }, [loadAlerts]);

  return (
    <Card>
      <h2>
        <ShieldCheck size={18} /> Supervisor Feed
      </h2>
      {alerts.length === 0 && <p>No alerts.</p>}
      {alerts.map((alert) => (
        <Row key={alert.id}>
          <span>
            [{alert.level}] {alert.code}
          </span>
          <strong>{alert.message}</strong>
        </Row>
      ))}
    </Card>
  );
}

function TaskDetail({ taskId }: { taskId: string }) {
  const selectedTask = useAgentStore((state) => state.selectedTask);
  const selectedTaskEvents = useAgentStore((state) => state.selectedTaskEvents);
  const selectedTaskSupervisorEvents = useAgentStore(
    (state) => state.selectedTaskSupervisorEvents
  );
  const loadTaskDetail = useAgentStore((state) => state.loadTaskDetail);
  const clearTaskDetail = useAgentStore((state) => state.clearTaskDetail);

  useEffect(() => {
    void loadTaskDetail(taskId);
    return () => clearTaskDetail();
  }, [clearTaskDetail, loadTaskDetail, taskId]);

  return (
    <Card>
      <h2>Task Detail</h2>
      {!selectedTask && <p>Loading task...</p>}
      {selectedTask && (
        <>
          <p>
            <Meta>{selectedTask.id}</Meta> {selectedTask.title}
          </p>
          <p>Goal: {selectedTask.goal}</p>
          <p>
            Status: {selectedTask.status} / Priority: {selectedTask.priority}
          </p>
          <h3>Quality Gate History</h3>
          {selectedTaskEvents
            .filter((event) => {
              if (event.type !== "tool.executed") {
                return false;
              }
              const tool = (event.payload as { tool?: string }).tool;
              return tool === "quality-gate";
            })
            .map((event) => {
              const payload = event.payload as {
                ok?: boolean;
                attempts?: number;
              };
              return (
                <Row key={event.id}>
                  <span>
                    <Meta>{payload.ok ? "pass" : "fail"}</Meta>
                  </span>
                  <strong>
                    attempts={payload.attempts ?? "-"} @{" "}
                    {new Date(event.timestamp).toLocaleTimeString()}
                  </strong>
                </Row>
              );
            })}

          <h3>Supervisor Signals</h3>
          {selectedTaskSupervisorEvents.length === 0 && <p>No supervisor events.</p>}
          {selectedTaskSupervisorEvents.map((event) => {
            const payload = event.payload as {
              alert?: { level?: string; code?: string; message?: string };
            };
            return (
              <Row key={event.id}>
                <span>
                  <Meta>{payload.alert?.level ?? "info"}</Meta>{" "}
                  {payload.alert?.code ?? event.type}
                </span>
                <strong>
                  {payload.alert?.message ?? "supervisor message"} @{" "}
                  {new Date(event.timestamp).toLocaleTimeString()}
                </strong>
              </Row>
            );
          })}

          <h3>All Task Events</h3>
          {selectedTaskEvents.map((event) => (
            <Row key={event.id}>
              <span>
                <Meta>{event.type}</Meta>
              </span>
              <strong>{new Date(event.timestamp).toLocaleTimeString()}</strong>
            </Row>
          ))}
        </>
      )}
    </Card>
  );
}

export default function App() {
  return (
    <Container>
      <h1>Risable Control Plane</h1>
      <Nav>
        <Link href="/">Dashboard</Link>
        <Link href="/supervisor">Supervisor</Link>
      </Nav>
      <Switch>
        <Route path="/" component={Dashboard} />
        <Route path="/supervisor" component={Supervisor} />
        <Route path="/tasks/:taskId">
          {(params: { taskId: string }) => <TaskDetail taskId={params.taskId} />}
        </Route>
      </Switch>
    </Container>
  );
}
