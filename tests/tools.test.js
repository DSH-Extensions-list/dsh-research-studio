import test from "node:test";
import assert from "node:assert/strict";
import { registerResearchTools } from "../src/tools.js";
function fixture() {
  const tools = new Map();
  const project = { id: "p", sessionId: "owner", revision: 2, files: [] };
  const service = {
    list: async () => [project],
    load: async () => project,
    command: async (id, c) => ({ ...project, last: c }),
    readArtifact: async () => ({
      path: "a.md",
      content: "evidence",
      hash: "abc",
    }),
  };
  const ctx = {
    tools: {
      register: (t) => {
        tools.set(t.name, t);
        return () => tools.delete(t.name);
      },
    },
    effect: (f) => f(),
  };
  registerResearchTools(ctx, service);
  return tools;
}
test("Research assistant reads only its bound project and keeps evidence paths", async () => {
  const tools = fixture();
  const result = await tools
    .get("research_source")
    .execute(
      { projectId: "p", path: "a.md" },
      { agent: { id: "owner", session: { header: {} } } },
    );
  assert.equal(result.result.content, "evidence");
  await assert.rejects(
    tools
      .get("research_source")
      .execute(
        { projectId: "p", path: "a.md" },
        { agent: { id: "other", session: { header: {} } } },
      ),
    /bound/,
  );
});
test("Research workers can inspect their parent project but cannot mutate its run", async () => {
  const tools = fixture();
  const exec = {
    agent: {
      id: "child",
      session: { header: { origin: "subagent", parentSession: "owner" } },
    },
  };
  assert.equal(
    (await tools.get("research_status").execute({ projectId: "p" }, exec))
      .result.id,
    "p",
  );
  await assert.rejects(
    tools
      .get("research_command")
      .execute(
        {
          projectId: "p",
          command: {
            action: "start",
            expectedRevision: 2,
            idempotencyKey: "x",
          },
        },
        exec,
      ),
    /owning/,
  );
});
