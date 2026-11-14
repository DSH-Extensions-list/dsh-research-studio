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
    artifact: "notes/historical.md",
    artifactHash: "oldhash",
    artifactRevision: 2,
    artifactLine: "L9",
    requestId: "req-1",
    stage: "subset",
  });
  assert.equal(calls[0].agentPreset, "research");
  assert.equal(calls[1].sessionId, "native-1");
  assert.equal(calls[1].requestId, "req-1");
  assert.match(calls[1].content[0].text, /p1/);
  assert.match(calls[1].content[0].text, /run1/);
  assert.match(calls[1].content[0].text, /"artifactHash":"oldhash"/);
  assert.match(calls[1].content[0].text, /"artifactRevision":2/);
  assert.match(calls[1].content[0].text, /"artifactLine":"L9"/);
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
  const adapter = createDshAdapter({}, { executionBackend: "conductor" });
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
  }, { executionBackend: "conductor" });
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
  }, { executionBackend: "conductor" });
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
    reserveRun: async () => {},
    releaseRun: (owner, run) => releases.push([owner, run]),
  };
  const adapter = createDshAdapter({
    conductorResearch: bridge,
    agents: { get: () => ({ id: "s", session: { header: {} } }) },
  });
  await adapter.syncProject({
    id: "p",
    sessionId: "s",
    activeRunId: "r",
    status: "paused",
  });
  assert.equal(releases.length, 0);
  await adapter.syncProject({
    id: "p",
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
        return { kind: "sequenced", asOfSeq: 0, values: { agentPreset: "research" } };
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

test("held/unresolved project leases survive adapter disposal and reconcile before a fresh adapter admits work", async () => {
  const leases = new Map();
  const released = [];
  const owner = { id: "s", session: { id: "s", header: {} } };
  const make = () => ({
    agents: { get: () => owner },
    conductorResearch: {
      version: 1,
      reserveRun: async ({ agent, projectId, runId }) => {
        const old = leases.get(agent.id);
        if (old && (old.projectId !== projectId || old.runId !== runId))
          throw Error("conflicting owner");
        leases.set(agent.id, { projectId, runId });
      },
      releaseRun: async (id, run, project) => {
        const old = leases.get(id);
        if (old?.runId === run && old.projectId === project) {
          released.push([id, run]);
          leases.delete(id);
        }
      },
    },
  });
  let adapter = createDshAdapter(make());
  await adapter.syncProject({
    id: "p",
    sessionId: "s",
    activeRunId: "r",
    status: "paused",
  });
  await adapter.dispose();
  assert.equal(leases.get("s").runId, "r");
  assert.equal(released.length, 0);
  adapter = createDshAdapter(make());
  await adapter.restoreProjects([
    {
      id: "p",
      sessionId: "s",
      activeRunId: "r",
      status: "cleanup_unverified",
      pendingExperiment: { pid: 123 },
    },
  ]);
  assert.equal(leases.get("s").runId, "r");
  await adapter.syncProject({
    id: "p",
    sessionId: "s",
    activeRunId: "r",
    status: "cancelled",
    pendingExperiment: { pid: 123 },
  });
  assert.equal(released.length, 0);
  await adapter.syncProject({
    id: "p",
    sessionId: "s",
    activeRunId: "r",
    status: "cancelled",
    pendingExperiment: null,
  });
  assert.deepEqual(released, [["s", "r"]]);
  await adapter.dispose();
  assert.equal(leases.size, 0);
});

test("plugin gates public operations until saved owners reconcile and keeps their lease through unload", async (t) => {
  const fs = await import("node:fs/promises");
  const os = await import("node:os");
  const path = await import("node:path");
  const { createResearchService } = await import("../src/service.js");
  const Research = await import("../index.js");
  const dir = await fs.mkdtemp(
    path.join(os.tmpdir(), "research-owner-startup-"),
  );
  const root = path.join(dir, "research");
  const leases = new Map();
  const owner = {
    id: "saved-owner",
    session: { id: "saved-owner", header: {} },
  };
  let admitted = false;
  const seed = await createResearchService({
    root,
    dispatch: async (request) => {
      admitted = true;
      return new Promise((resolve) =>
        request.signal.addEventListener("abort", () => resolve({}), {
          once: true,
        }),
      );
    },
  });
  const project = await seed.create({
    title: "saved",
    question: "resume safely",
    cwd: dir,
    sessionId: owner.id,
  });
  await seed.command(project.id, {
    action: "start",
    expectedRevision: project.revision,
    idempotencyKey: "start",
  });
  while (!admitted) await new Promise((r) => setTimeout(r, 5));
  const expectedRun = (await seed.load(project.id)).activeRunId;
  await seed.dispose();
  let cleanup,
    published = false,
    publicService,
    applying,
    reserving,
    releaseReservation,
    reconcile;
  const reservationStarted = new Promise((resolve) => (reserving = resolve));
  let hold = new Promise((resolve) => (releaseReservation = resolve));
  const bridge = {
    version: 1,
    reserveRun: async ({ agent, projectId, runId }) => {
      reserving();
      await hold;
      leases.set(agent.id, { projectId, runId });
    },
    releaseRun: async (id, run, projectId) => {
      const held = leases.get(id);
      if (held?.runId === run && held.projectId === projectId)
        leases.delete(id);
    },
  };
  const ctx = {
    get: (name) =>
      name === "workingDirectory"
        ? { defaultDirectory: dir }
        : name === "conductorResearch"
          ? bridge
          : undefined,
    agents: { get: () => owner },
    conductorResearch: bridge,
    logger: { warn: () => {} },
    provide: (name, value) => {
      if (name === "researchStudio") {
        publicService = value.service;
        published = true;
      }
    },
    effect: (fn) => {
      cleanup = fn();
    },
    inject: (names, fn) => {
      if (names.length === 1 && names[0] === "conductorResearch") {
        reconcile = fn;
        return fn(ctx);
      }
    },
  };
  try {
    applying = Research.apply(ctx, { projectsDir: "research" });
    await reservationStarted;
    assert.equal(published, true);
    let listed = false;
    const listing = publicService.list().then((value) => {
      listed = true;
      return value;
    });
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(listed, false);
    releaseReservation();
    await applying;
    await listing;
    assert.equal(leases.get(owner.id).runId, expectedRun);
    assert.equal(leases.get(owner.id).projectId, project.id);
    const reloadStarted = new Promise((resolve) => (reserving = resolve));
    hold = new Promise((resolve) => (releaseReservation = resolve));
    const reloading = reconcile(ctx);
    reloading.catch(() => {});
    await reloadStarted;
    let finished = false;
    const gated = publicService.list().finally(() => {
      finished = true;
    });
    gated.catch(() => {});
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(
      finished,
      false,
      "reload reconciliation must gate public operations",
    );
    await publicService.dispose();
    await assert.rejects(gated, /abort|disposed/i);
    releaseReservation();
    await reloading.catch(() => {});
    assert.equal(
      leases.get(owner.id).projectId,
      project.id,
      "teardown must preserve the existing held lease",
    );
  } finally {
    releaseReservation();
    if (applying) await applying.catch(() => {});
    if (cleanup) await cleanup();
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test("startup resolves a cold terminal owner before releasing its saved native lease", async () => {
  let loaded = false,
    released = false;
  const owner = { id: "cold", session: { id: "cold", header: {} } };
  const adapter = createDshAdapter({
    agents: { get: () => (loaded ? owner : undefined) },
    sessionController: {
      resolveAgent: async () => {
        loaded = true;
        return { agent: owner };
      },
    },
    conductorResearch: {
      version: 1,
      releaseRun: async () => {
        assert.equal(loaded, true);
        released = true;
      },
    },
  });
  await adapter.restoreProjects([
    {
      id: "p",
      sessionId: "cold",
      activeRunId: "r",
      status: "completed_unverified",
    },
  ]);
  assert.equal(released, true);
  await adapter.dispose();
});

test("adapter teardown stops waiting for an uncancellable owner lookup and ignores late completion", async () => {
  let began,
    finish,
    stopped = false,
    reservations = 0;
  const started = new Promise((r) => (began = r));
  const owner = {
    id: "pending-owner",
    session: { id: "pending-owner", header: {} },
  };
  const adapter = createDshAdapter({
    agents: { get: () => undefined },
    sessionController: {
      resolveAgent: async () => {
        began();
        return new Promise((r) => (finish = r));
      },
    },
    conductorResearch: {
      version: 1,
      reserveRun: async () => {
        reservations++;
      },
    },
  });
  const restoring = adapter.restoreProjects([
    { id: "p", sessionId: owner.id, activeRunId: "r", status: "paused" },
  ]);
  restoring.catch(() => {});
  await started;
  const stopping = adapter.dispose().then(() => {
    stopped = true;
  });
  try {
    await new Promise((r) => setImmediate(r));
    assert.equal(stopped, true);
    await assert.rejects(restoring, /abort|disposed/i);
  } finally {
    finish({ agent: owner });
    await stopping;
    await restoring.catch(() => {});
  }
  assert.equal(reservations, 0);
});

test('stage and transport prompts require raw registered paths in packet evidence arrays',async()=>{
 const {promptFor}=await import('../src/controller.js');
 const project={activeRunId:'r',stage:'protocol',question:'Evidence contract',policy:{profile:'test'},runs:[{id:'r',counters:{}}]};
 let handoff;
 const adapter=createDshAdapter({agents:{get:()=>({id:'s'})},conductorResearch:{version:1,runStage:async request=>{handoff=request.prompt;return {packet:{ok:true}};}}},{executionBackend:'conductor'});
 try {
  await adapter.dispatchStage({sessionId:'s',stage:'protocol',prompt:'Execute',snapshot:{},signal:new AbortController().signal});
  for(const prompt of [promptFor(project),handoff]) {
   assert.match(prompt,/Each evidence array entry must be exactly a registered project-relative artifact path/);
   assert.match(prompt,/notes\/protocol\.txt/);
   assert.match(prompt,/Do not put Markdown, research: links, #L line fragments, narrative, hashes, revisions, or byte metadata in evidence arrays/);
   assert.match(prompt,/separate prose fields/);
  }
 } finally {await adapter.dispose();}
});

test('alpha.3 migration projection hints cannot authorize binding a Research session', async () => {
  let result = { kind: 'migration-required', values: { agentPreset: 'research' } };
  const adapter = createDshAdapter({ sessionController: { projections: async () => result } });
  try {
    await assert.rejects(adapter.validateSession('saved'), /migration/i);
    result = { kind: 'sequenced', asOfSeq: 4, values: { agentPreset: 'research' } };
    assert.equal(await adapter.validateSession('saved'), 'saved');
  } finally { await adapter.dispose(); }
});
