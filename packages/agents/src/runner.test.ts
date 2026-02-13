import { describe, expect, it } from "bun:test";
import { createAgentId, createSessionId, createTaskId } from "@risable/core";
import { CommanderRunner } from "./runner";

describe("CommanderRunner", () => {
  it("creates tasks from model plan lines", async () => {
    const tasks: unknown[] = [];
    const events: unknown[] = [];

    const runner = new CommanderRunner(
      {
        upsertTask: (task) => tasks.push(task),
        insertEvent: (event) => events.push(event)
      },
      {
        generate: async () => ({
          text: "- implement api\n- add tests\n- update ui",
          model: "mock",
          usedFallback: false
        })
      } as never
    );

    const created = await runner.tick({
      sessionId: createSessionId(),
      parentTaskId: createTaskId(),
      commanderAgentId: createAgentId(),
      objective: "Improve service"
    });

    expect(created.length).toBe(3);
    expect(tasks.length).toBe(3);
    expect(events.length).toBe(3);
    expect(created[0]?.priority).toBe("P0");
  });
});
