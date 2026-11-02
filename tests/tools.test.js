import test from "node:test";
import assert from "node:assert/strict";
import { registerResearchTools } from "../src/tools.js";
function fixture(source = { path: "a.md", content: "evidence", hash: "abc" }) {
  const tools = new Map();
  const project = { id: "p", sessionId: "owner", revision: 2, files: [] };
  const service = {
    list: async () => [project],
    load: async () => project,
    command: async (id, c) => ({ ...project, last: c }),
    readArtifact: async () => source,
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
    tools.get("research_command").execute(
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

test("source reads page long text and avoid flooding the model with binary bytes", async () => {
  const exec = { agent: { id: "owner", session: { header: {} } } };
  const tools = fixture({
    path: "paper.txt",
    content: Array.from({ length: 600 }, (_, i) => `line ${i + 1}`).join("\n"),
    hash: "abc",
    encoding: "utf8",
  });
  const value = await tools
    .get("research_source")
    .execute({ path: "paper.txt", startLine: 251, maxLines: 50 }, exec);
  assert.match(value.result.content, /^line 251/);
  assert.equal(value.result.lineStart, 251);
  assert.equal(value.result.lineEnd, 300);
  assert.equal(value.result.nextLine, 301);
  const binary = fixture({
    path: "paper.pdf",
    content: "YmFzZTY0",
    hash: "abc",
    encoding: "base64",
    mime: "application/pdf",
  });
  const result = await binary
    .get("research_source")
    .execute({ path: "paper.pdf" }, exec);
  assert.equal(result.result.content, null);
  assert.match(result.result.note, /binary|extracted/i);
});
