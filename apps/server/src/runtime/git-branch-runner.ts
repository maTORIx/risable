import { appendFileSync, mkdirSync } from "node:fs";
import { resolve } from "node:path";
import type { Task } from "@risable/core";
import type { QualityGate, QualityGateResult } from "./quality-gate";

type CommandResult = {
  ok: boolean;
  code: number;
  output: string;
};

export type BranchRunResult = {
  enabled: boolean;
  branch: string | null;
  workdir: string | null;
  committed: boolean;
  merged: boolean;
  mergeOutput: string;
  gate: QualityGateResult;
};

export class GitBranchRunner {
  private readonly worktreesRoot: string;
  private readonly integrationRoot: string;
  private readonly gitEnv: Record<string, string>;

  constructor(
    private readonly repoRoot: string,
    private readonly targetBranch: string,
    private readonly enabled = true
  ) {
    this.worktreesRoot = resolve(this.repoRoot, ".risable/worktrees");
    this.integrationRoot = resolve(this.repoRoot, ".risable/integration");
    mkdirSync(this.worktreesRoot, { recursive: true });
    mkdirSync(this.integrationRoot, { recursive: true });
    this.gitEnv = {
      ...process.env,
      GIT_AUTHOR_NAME: process.env.GIT_AUTHOR_NAME ?? "risable-bot",
      GIT_AUTHOR_EMAIL: process.env.GIT_AUTHOR_EMAIL ?? "risable@local",
      GIT_COMMITTER_NAME: process.env.GIT_COMMITTER_NAME ?? "risable-bot",
      GIT_COMMITTER_EMAIL: process.env.GIT_COMMITTER_EMAIL ?? "risable@local"
    };
  }

  runTask(task: Task, gate: QualityGate): BranchRunResult {
    if (!this.enabled) {
      const baseGate = gate.evaluate(task, this.repoRoot);
      return {
        enabled: false,
        branch: null,
        workdir: this.repoRoot,
        committed: false,
        merged: false,
        mergeOutput: "",
        gate: baseGate
      };
    }

    const agentSlug = this.slug(task.assignee ?? "executor-default");
    const branch = `agent/${agentSlug}`;
    const workdir = resolve(this.worktreesRoot, agentSlug);
    const prepared = this.ensureAgentWorktree(branch, workdir);
    if (!prepared.ok) {
      const fallbackGate = gate.evaluate(task, this.repoRoot);
      return {
        enabled: true,
        branch,
        workdir: this.repoRoot,
        committed: false,
        merged: false,
        mergeOutput: prepared.output,
        gate: fallbackGate
      };
    }

    const journalPath = resolve(workdir, ".risable/agent-journal", `${agentSlug}.log`);
    mkdirSync(resolve(workdir, ".risable/agent-journal"), { recursive: true });
    appendFileSync(
      journalPath,
      `${new Date().toISOString()} task=${task.id} title=${task.title}\n`,
      "utf8"
    );

    this.run(["git", "-C", workdir, "add", journalPath], this.repoRoot);
    const commit = this.run(
      ["git", "-C", workdir, "commit", "-m", `agent(${task.id}): ${task.title}`],
      this.repoRoot
    );
    const committed = commit.ok;

    const gateResult = gate.evaluate(task, workdir);
    if (!gateResult.ok || !committed) {
      return {
        enabled: true,
        branch,
        workdir,
        committed,
        merged: false,
        mergeOutput: commit.output,
        gate: gateResult
      };
    }

    const merged = this.mergeIntoTarget(branch);
    return {
      enabled: true,
      branch,
      workdir,
      committed,
      merged: merged.ok,
      mergeOutput: merged.output,
      gate: gateResult
    };
  }

  private ensureAgentWorktree(branch: string, workdir: string): CommandResult {
    const check = this.run(["git", "-C", workdir, "rev-parse", "--is-inside-work-tree"], this.repoRoot);
    if (check.ok) {
      return check;
    }
    const exists = this.run(
      ["git", "-C", this.repoRoot, "show-ref", "--verify", "--quiet", `refs/heads/${branch}`],
      this.repoRoot
    );
    if (exists.ok) {
      return this.run(["git", "-C", this.repoRoot, "worktree", "add", workdir, branch], this.repoRoot);
    }
    return this.run(
      ["git", "-C", this.repoRoot, "worktree", "add", "-b", branch, workdir, "HEAD"],
      this.repoRoot
    );
  }

  private mergeIntoTarget(branch: string): CommandResult {
    const integrationDir = resolve(this.integrationRoot, this.slug(this.targetBranch));
    const check = this.run(
      ["git", "-C", integrationDir, "rev-parse", "--is-inside-work-tree"],
      this.repoRoot
    );
    if (!check.ok) {
      const add = this.run(
        ["git", "-C", this.repoRoot, "worktree", "add", integrationDir, this.targetBranch],
        this.repoRoot
      );
      if (!add.ok) {
        return add;
      }
    }

    const merge = this.run(
      ["git", "-C", integrationDir, "merge", "--no-ff", "--no-edit", branch],
      this.repoRoot
    );
    if (!merge.ok) {
      this.run(["git", "-C", integrationDir, "merge", "--abort"], this.repoRoot);
    }
    return merge;
  }

  private run(command: string[], cwd: string): CommandResult {
    const proc = Bun.spawnSync(command, {
      cwd,
      stdout: "pipe",
      stderr: "pipe",
      env: this.gitEnv
    });
    const output = `${proc.stdout.toString()}\n${proc.stderr.toString()}`.trim();
    return {
      ok: proc.exitCode === 0,
      code: proc.exitCode,
      output
    };
  }

  private slug(raw: string): string {
    return raw.toLowerCase().replace(/[^a-z0-9._-]+/g, "-");
  }
}
