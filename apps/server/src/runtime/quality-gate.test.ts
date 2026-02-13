import { describe, expect, it } from "bun:test";
import { createSessionId, createTaskId, type Task } from "@risable/core";
import { QualityGate, type GateCheckResult } from "./quality-gate";

const mkTask = (): Task => {
  const now = new Date().toISOString();
  return {
    id: createTaskId(),
    sessionId: createSessionId(),
    parentTaskId: null,
    title: "quality",
    goal: "quality",
    priority: "P1",
    status: "running",
    assignee: null,
    createdAt: now,
    updatedAt: now
  };
};

const ok = (check: GateCheckResult["check"]): GateCheckResult => ({
  check,
  ok: true,
  code: 0,
  output: "ok",
  durationMs: 1
});

const fail = (check: GateCheckResult["check"]): GateCheckResult => ({
  check,
  ok: false,
  code: 1,
  output: "failed",
  durationMs: 1
});

describe("QualityGate", () => {
  it("retries and eventually succeeds", () => {
    let count = 0;
    const gate = new QualityGate((command) => {
      const check = (command[2] === "typecheck"
        ? "typecheck"
        : command[1] === "test"
          ? "test"
          : "lint") as GateCheckResult["check"];
      count += 1;
      if (check === "typecheck" && count === 1) {
        return fail("typecheck");
      }
      return ok(check);
    }, 2);

    const result = gate.evaluate(mkTask());
    expect(result.ok).toBe(true);
    expect(result.attempts).toBe(2);
  });

  it("fails after retry limit", () => {
    const gate = new QualityGate(() => fail("typecheck"), 2);
    const result = gate.evaluate(mkTask());
    expect(result.ok).toBe(false);
    expect(result.attempts).toBe(3);
    expect(result.checks[0]?.check).toBe("typecheck");
  });
});
