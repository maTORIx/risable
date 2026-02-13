import { resolve } from "node:path";
import type { Task } from "@risable/core";

export type GateCheck = "typecheck" | "test" | "lint";

export type GateCheckResult = {
  check: GateCheck;
  ok: boolean;
  code: number;
  output: string;
  durationMs: number;
};

export type QualityGateResult = {
  ok: boolean;
  attempts: number;
  checks: GateCheckResult[];
};

export type CommandRunner = (command: string[], cwd: string) => GateCheckResult;

const ROOT_DIR = resolve(import.meta.dir, "../../..");

const runCommand: CommandRunner = (command, cwd) => {
  const started = performance.now();
  const proc = Bun.spawnSync(command, { cwd, stdout: "pipe", stderr: "pipe" });
  const output = `${proc.stdout.toString()}\n${proc.stderr.toString()}`.trim();
  return {
    check: "typecheck",
    ok: proc.exitCode === 0,
    code: proc.exitCode,
    output,
    durationMs: Math.round(performance.now() - started)
  };
};

export class QualityGate {
  constructor(
    private readonly run: CommandRunner = runCommand,
    private readonly maxRetries = 2,
    private readonly rootDir = ROOT_DIR
  ) {}

  evaluate(_task: Task, cwd = this.rootDir): QualityGateResult {
    const checks: GateCheck[] = ["typecheck", "test", "lint"];
    let attempts = 0;
    let latestResults: GateCheckResult[] = [];

    while (attempts <= this.maxRetries) {
      attempts += 1;
      latestResults = this.runChecks(checks, cwd);
      if (latestResults.every((r) => r.ok)) {
        return { ok: true, attempts, checks: latestResults };
      }
    }

    return {
      ok: false,
      attempts,
      checks: latestResults
    };
  }

  private runChecks(checks: GateCheck[], cwd: string): GateCheckResult[] {
    const results: GateCheckResult[] = [];
    for (const check of checks) {
      const command = this.getCommand(check);
      const res = this.run(command, cwd);
      results.push({ ...res, check });
      if (!res.ok) {
        break;
      }
    }
    return results;
  }

  private getCommand(check: GateCheck): string[] {
    if (check === "typecheck") {
      return ["bun", "run", "typecheck"];
    }
    if (check === "test") {
      return ["bun", "test"];
    }
    return ["bun", "run", "lint"];
  }
}
