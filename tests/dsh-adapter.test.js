import test from "node:test";
import assert from "node:assert/strict";
import { createDshAdapter, foldSessionEvent } from "../src/dsh-adapter.js";

test("native session creation and prompt admission retain project/run binding and request identity", async () => {
  const calls = [];
  const ctx = {
    sessionController: {
      create: async (r) => {
        calls.push(r);
        return { sessionId: "native-1", agentPreset: r.agentPreset };
      },
      prompt: async (r) => {
        calls.push(r);
        return { accepted: true };
      },
      cancel: (r) => {
        calls.push(r);
        return { accepted: true };
      },
    },
  };
  const adapter = createDshAdapter(ctx);
  assert.equal(
    await adapter.createSession({ cwd: "/tmp/study", title: "Study" }),
    "native-1",
  );
  const project = {
    id: "p1",
    sessionId: "native-1",
    activeRunId: "run1",
    revision: 3,
  };
  await adapter.chat(project, {
    text: "Why rejected?",
    requestId: "req-1",
    stage: "subset",
  });
  assert.equal(calls[0].agentPreset, "research");
  assert.equal(calls[1].sessionId, "native-1");
  assert.equal(calls[1].requestId, "req-1");
  assert.match(calls[1].content[0].text, /p1/);
  assert.match(calls[1].content[0].text, /run1/);
  await adapter.stop(project);
  assert.equal(calls[2].sessionId, "native-1");
  await adapter.dispose();
});

test("native stream folding keeps user text, assistant output, tool reads and replaces live output once committed", () => {
  const s = {
    messages: [],
    blocks: {},
    running: false,
    tools: [],
    streamingText: "",
    streamRevision: 0,
  };
  foldSessionEvent(s, {
    type: "event",
    event: {
      type: "user/message",
      seq: 1,
      data: { id: "u", content: [{ type: "text", text: "question" }] },
    },
  });
  foldSessionEvent(s, {
    type: "assistant-stream",
    frame: { type: "start", attemptId: "a", revision: 1 },
  });
  foldSessionEvent(s, {
    type: "assistant-stream",
    frame: {
      type: "chunk",
      attemptId: "a",
      revision: 2,
      index: 0,
      chunk: { type: "text-delta", index: 0, text: "answer" },
    },
  });
  assert.equal(s.streamingText, "answer");
  foldSessionEvent(s, {
    type: "event",
    event: {
      type: "assistant/message",
      seq: 2,
      data: {
        message: {
          id: "m",
          content: [
            { type: "text", text: "answer" },
            { type: "tool-call", name: "research_source", arguments: "{}" },
          ],
        },
      },
    },
  });
  foldSessionEvent(s, {
    type: "assistant-stream",
    frame: { type: "end", attemptId: "a", revision: 3 },
  });
  assert.equal(s.messages.length, 2);
  assert.equal(s.messages[1].text, "answer");
  assert.equal(s.streamingText, "");
  assert.equal(s.tools.at(-1).name, "research_source");
});

test("stage execution refuses missing Conductor bridge rather than making direct requests", async () => {
  const adapter = createDshAdapter({});
  await assert.rejects(
    adapter.dispatchStage({ sessionId: "s1", stage: "limitations" }),
    /Conductor.*bridge/,
  );
  await adapter.dispose();
});

test("stage dispatch preserves model provenance returned by shared bridge", async () => {
  const parent = { id: "s1" };
  const calls = [];
  const adapter = createDshAdapter({
    agents: { get: () => parent },
    conductorResearch: {
      version: 1,
      runStage: async (r) => {
        calls.push(r);
        return {
          packet: { verdict: "Good" },
          model: {
            assigned: {
              provider: "bharatcode",
              model: "deepseek-v4.1-flash",
              reasoningEffort: "max",
            },
            observed: {
              provider: "bharatcode",
              model: "deepseek-v4.1-flash",
              reasoningEffort: "max",
            },
          },
        };
      },
    },
  });
  const result = await adapter.dispatchStage({
    sessionId: "s1",
    stage: "subset",
    prompt: "Execute",
    snapshot: { cwd: "/tmp/study" },
    signal: new AbortController().signal,
  });
  assert.equal(calls[0].agent, parent);
  assert.equal(result.model.observed.reasoningEffort, "max");
  await adapter.dispose();
});

test("native stream revision resets when an agent generation restarts", () => {
  const s = {
    messages: [],
    blocks: {},
    running: false,
    tools: [],
    streamingText: "",
    streamRevision: 20,
  };
  foldSessionEvent(s, {
    type: "assistant-stream",
    frame: { type: "start", attemptId: "new-agent", revision: 1 },
  });
  foldSessionEvent(s, {
    type: "assistant-stream",
    frame: {
      type: "chunk",
      attemptId: "new-agent",
      revision: 2,
      index: 0,
      chunk: { type: "text-delta", index: 0, text: "new answer" },
    },
  });
  assert.equal(s.streamingText, "new answer");
  assert.equal(s.streamRevision, 2);
});

test("starting a saved project resumes its native Research owner after host restart", async () => {
  const parent = { id: "saved" };
  let resumed = 0;
  const adapter = createDshAdapter({
    agents: { get: () => undefined },
    sessionController: {
      resolveAgent: async (id) => {
        assert.equal(id, "saved");
        resumed++;
        return { agent: parent };
      },
    },
    conductorResearch: {
      version: 1,
      runStage: async () => ({
        packet: { ok: true },
        model: { assigned: { provider: "test", model: "test" } },
      }),
    },
  });
  await adapter.dispatchStage({
    sessionId: "saved",
    stage: "protocol",
    prompt: "test",
    snapshot: {},
    signal: new AbortController().signal,
  });
  assert.equal(resumed, 1);
  await adapter.dispose();
});

test("terminal project state releases the captured Conductor run lease while pause preserves it", async () => {
  const releases = [];
  const bridge = {
    version: 1,
    releaseRun: (owner, run) => releases.push([owner, run]),
  };
  const adapter = createDshAdapter({ conductorResearch: bridge });
  adapter.syncProject({ sessionId: "s", activeRunId: "r", status: "paused" });
  assert.equal(releases.length, 0);
  adapter.syncProject({
    sessionId: "s",
    activeRunId: "r",
    status: "completed_unverified",
  });
  assert.deepEqual(releases, [["s", "r"]]);
  await adapter.dispose();
});

test("chat projection excludes model-only context and skills from the human transcript", () => {
  const s = {
    messages: [],
    blocks: {},
    running: false,
    tools: [],
    streamingText: "",
    streamRevision: 0,
  };
  foldSessionEvent(s, {
    type: "event",
    event: {
      type: "user/message",
      seq: 1,
      data: {
        id: "context",
        content: [{ type: "text", text: "runtime internals" }],
        source: { kind: "runtime-context", form: "context" },
      },
    },
  });
  foldSessionEvent(s, {
    type: "event",
    event: {
      type: "user/message",
      seq: 2,
      data: {
        id: "human",
        content: [{ type: "text", text: "Why rejected?" }],
        source: { kind: "user" },
      },
    },
  });
  assert.deepEqual(
    s.messages.map((m) => m.text),
    ["Why rejected?"],
  );
});

test("native tool result envelopes settle sidebar activity rather than leaving permanent spinners", () => {
  const s = {
    messages: [],
    blocks: {},
    running: false,
    tools: [],
    streamingText: "",
    streamRevision: 0,
  };
  foldSessionEvent(s, {
    type: "event",
    event: {
      type: "tool/call",
      seq: 1,
      data: {
        callId: "read1",
        name: "research_source",
        arguments: { path: "notes/a.md" },
      },
    },
  });
  foldSessionEvent(s, {
    type: "event",
    event: {
      type: "tool/result",
      seq: 2,
      data: {
        message: {
          toolCallId: "read1",
          isError: false,
          content: [{ type: "text", text: "evidence" }],
        },
      },
    },
  });
  assert.deepEqual(
    s.tools.map((t) => ({ id: t.id, name: t.name, status: t.status })),
    [{ id: "read1", name: "research_source", status: "completed" }],
  );
});

test("binding the current Research session supplies native projection cancellation", async () => {
  let signal;
  const adapter = createDshAdapter({
    sessionController: {
      projections: async (_request, supplied) => {
        supplied.throwIfAborted();
        signal = supplied;
        return { values: { agentPreset: "research" } };
      },
    },
  });
  assert.equal(
    await adapter.validateSession("current-research"),
    "current-research",
  );
  assert.ok(signal instanceof AbortSignal);
  await adapter.dispose();
  assert.equal(signal.aborted, true);
});
