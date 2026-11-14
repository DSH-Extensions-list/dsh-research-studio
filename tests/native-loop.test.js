import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { Context } from "@deepseek-ai/cordis";
import { SessionId } from "@deepseek-ai/dsh-session";
import {
  LlmAdapter,
  ToolCallId,
  createUserMessage,
} from "@deepseek-ai/dsh-llm";
import {
  mountAgentLoopTestDependencies,
  mountAgentLoopTestHarness,
} from "@deepseek-ai/dsh-agent-loop-testkit";
import * as Research from "../index.js";
import * as AgentPlugin from "../src/agent-plugin.js";
import { foldSessionEvent } from "../src/dsh-adapter.js";

test("real native DSH agent loop answers from the bound project source and retains its citation in the transcript", async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "research-native-"));
  const ctx = new Context();
  let calls = 0,
    projectId,
    expectedHash;
  class Scripted extends LlmAdapter {
    async resolveModel(provider, model) {
      return {
        provider,
        id: model,
        name: model,
        context: { contextWindow: 100000 },
        defaultMaxTokens: 4096,
      };
    }
    async modelInfo() {
      return { context: { contextWindow: 100000 }, defaultMaxTokens: 4096 };
    }
    async *stream(options) {
      calls++;
      if (calls === 1) {
        const id = ToolCallId("source-read"),
          args = JSON.stringify({ projectId, path: "notes/decision.md" });
        yield { type: "block-start", index: 0, blockType: "tool-call" };
        yield {
          type: "tool-call-delta",
          index: 0,
          id,
          name: "research_source",
          argumentsDelta: args,
        };
        yield {
          type: "block-end",
          index: 0,
          block: {
            type: "tool-call",
            id,
            name: "research_source",
            arguments: args,
          },
        };
        yield { type: "finish", reason: { kind: "tool-calls" } };
        return;
      }
      const toolText = options.messages
        .filter((m) => m.role === "tool")
        .flatMap((m) =>
          m.content.filter((b) => b.type === "text").map((b) => b.text),
        )
        .join("\n");
      assert.match(
        toolText,
        /The candidate was rejected because it used an incompatible split/,
      );
      assert.match(toolText, new RegExp(expectedHash));
      const text = `The saved decision rejects the incompatible split. [Decision](research:notes/decision.md?hash=${expectedHash}#L1)`;
      yield { type: "block-start", index: 0, blockType: "text" };
      yield { type: "text-delta", index: 0, text };
      yield { type: "block-end", index: 0, block: { type: "text", text } };
      yield { type: "finish", reason: { kind: "stop" } };
    }
  }
  try {
    await mountAgentLoopTestDependencies(ctx, {
      tools: { mode: "native" },
      workingDirectory: true,
    });
    await ctx.plugin(Research, { projectsDir: path.join(dir, "state") });
    await ctx.plugin(AgentPlugin);
    const harness = await mountAgentLoopTestHarness(ctx);
    ctx.llm.registerAdapter(["research-test"], new Scripted());
    const owner = await harness.create(SessionId("native-research-chat"), {
      provider: "research-test",
      model: "scripted",
    });
    const service = ctx.researchStudio.service;
    const p = await service.create({
      title: "Transport qualification",
      question: "Explain this saved decision",
      cwd: dir,
      sessionId: owner.id,
    });
    projectId = p.id;
    await service.command(p.id, {
      action: "record",
      path: "notes/decision.md",
      content:
        "The candidate was rejected because it used an incompatible split.",
      expectedRevision: p.revision,
      idempotencyKey: "record-native-source",
      ownerSessionId: owner.id,
    });
    expectedHash = (await service.readArtifact(p.id, "notes/decision.md")).hash;
    owner.followup(
      createUserMessage({
        content: [{ type: "text", text: "Why was this candidate rejected?" }],
        source: { kind: "user" },
      }),
    );
    await owner.whenIdle();
    const state = {
      messages: [],
      blocks: {},
      tools: [],
      running: false,
      streamingText: "",
      streamRevision: 0,
    };
    for (const event of owner.session.snapshotEvents())
      foldSessionEvent(state, { type: "event", event });
    assert.equal(calls, 2);
    assert.match(state.messages.at(-1).text, /incompatible split/);
    assert.match(
      state.messages.at(-1).text,
      /research:notes\/decision.md\?hash=/,
    );
    assert.equal(state.running, false);
  } finally {
    await ctx.fiber.dispose();
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test("mounted Research host declares native agent access for stage dispatch", async () => {
  const dir = await fs.mkdtemp(
    path.join(os.tmpdir(), "research-dispatch-scope-"),
  );
  const ctx = new Context();
  try {
    await mountAgentLoopTestDependencies(ctx, {
      tools: { mode: "native" },
      workingDirectory: true,
    });
    const harness = await mountAgentLoopTestHarness(ctx);
    const owner = await harness.create(SessionId("research-dispatch-owner"), {
      provider: "fixture",
      model: "fixture",
    });
    let received;
    ctx.provide("conductorResearch", {
      version: 1,
      reserveRun: async () => {},
      releaseRun: async () => {},
      runStage: async (request) => {
        received = request.agent;
        return {
          packet: { transport: "fixture" },
          model: { assigned: { provider: "fixture", model: "fixture" } },
        };
      },
    });
    await ctx.plugin(Research, { projectsDir: path.join(dir, "research"), executionBackend: "conductor" });
    const studio = ctx.get("researchStudio");
    const result = await studio.adapter.dispatchStage({
      sessionId: owner.id,
      stage: "protocol",
      prompt: "Scope qualification only",
      snapshot: { cwd: dir },
      signal: new AbortController().signal,
    });
    assert.equal(received, owner);
    assert.equal(result.transport, "fixture");
  } finally {
    await ctx.fiber.dispose();
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test("cold cancelled owner composes native Research tools while public operations wait for startup recovery", async () => {
  const { createResearchService } = await import("../src/service.js");
  const dir = await fs.mkdtemp(
    path.join(os.tmpdir(), "research-native-recovery-"),
  );
  const root = path.join(dir, "state");
  const ownerId = SessionId("cold-research-recovery");
  const seed = await createResearchService({
    root,
    dispatch: async () => ({}),
  });
  let project = await seed.create({
    title: "saved cancelled",
    question: "recover owner without cycle",
    cwd: dir,
    sessionId: ownerId,
    policy: { maxExecutionRetries: 0 },
  });
  await seed.command(project.id, {
    action: "start",
    expectedRevision: project.revision,
    idempotencyKey: "seed-start",
  });
  while ((project = await seed.load(project.id)).status !== "execution_error")
    await new Promise((r) => setTimeout(r, 5));
  await seed.command(project.id, {
    action: "cancel",
    expectedRevision: project.revision,
    idempotencyKey: "seed-cancel",
  });
  await seed.dispose();
  const ctx = new Context();
  let composed, releaseStarted, releaseGate;
  const composition = new Promise((r) => (composed = r)),
    releasing = new Promise((r) => (releaseStarted = r)),
    hold = new Promise((r) => (releaseGate = r));
  let mounting, owner;
  try {
    await mountAgentLoopTestDependencies(ctx, {
      tools: { mode: "native" },
      workingDirectory: true,
    });
    const harness = await mountAgentLoopTestHarness(ctx);
    ctx.provide("sessionController", {
      resolveAgent: async (id) => {
        assert.equal(id, ownerId);
        composed();
        await ctx.plugin(AgentPlugin);
        owner = await harness.create(ownerId, {
          provider: "fixture",
          model: "unused",
        });
        return { agent: owner };
      },
    });
    ctx.provide("conductorResearch", {
      version: 1,
      reserveRun: async () => {},
      releaseRun: async () => {
        releaseStarted();
        await hold;
      },
    });
    mounting = Promise.resolve(ctx.plugin(Research, { projectsDir: root }));
    mounting.catch(() => {});
    await composition;
    const studio = ctx.get("researchStudio");
    assert.ok(
      studio,
      "native composition must see the gated service handle before recovery finishes",
    );
    let listed = false;
    const listing = studio.service.list().then((value) => {
      listed = true;
      return value;
    });
    await releasing;
    await new Promise((r) => setImmediate(r));
    assert.equal(
      listed,
      false,
      "public list must not bypass pending owner recovery",
    );
    releaseGate();
    await mounting;
    const projects = await listing;
    assert.equal(projects[0].status, "cancelled");
    const status = ctx.tools.get("research_status", owner);
    assert.ok(status, "actual Research tools must be composed");
    const result = await status.execute(
      {},
      { agent: owner, signal: new AbortController().signal },
    );
    assert.equal(result.result.id, project.id);
  } finally {
    releaseGate();
    // Let the pre-fix dependency cycle unwind after the intended failed assertion.
    if (mounting && !ctx.get("researchStudio"))
      ctx.provide("researchStudio", {
        version: 1,
        service: { list: async () => [] },
      });
    if (mounting) await Promise.resolve(mounting).catch(() => {});
    await ctx.fiber.dispose();
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test("every Research stage packet schema is accepted by the native DSH structured-output boundary", async () => {
  const { assertObjectJsonSchema } = await import("@deepseek-ai/dsh-tools");
  const { STAGE_SCHEMAS, stagePacketSchema } = await import(
    "../src/controller.js"
  );
  for (const stage of Object.keys(STAGE_SCHEMAS))
    assert.doesNotThrow(
      () => assertObjectJsonSchema(stagePacketSchema(stage)),
      stage,
    );
});

test('real native spawn produces a structured critic packet without Conductor', async () => {
  const {default:Subagents,STRUCTURED_OUTPUT_TOOL}=await import('@deepseek-ai/dsh-subagent');
  const Spawn=await import('@deepseek-ai/dsh-subagent-spawn-in-process');
  const ctx=new Context();
  let streams=0;
  class Structured extends LlmAdapter {
    async resolveModel(provider,model) {return {provider,id:model,name:model,context:{contextWindow:100000},defaultMaxTokens:4096};}
    async modelInfo(){return {context:{contextWindow:100000},defaultMaxTokens:4096};}
    async *stream(options) {
      streams++;
      assert.ok(options.tools.some(t=>t.name===STRUCTURED_OUTPUT_TOOL));
      const id=ToolCallId(`structured-${streams}`),args=JSON.stringify({ok:true});
      yield {type:'block-start',index:0,blockType:'tool-call'};
      yield {type:'tool-call-delta',index:0,id,name:STRUCTURED_OUTPUT_TOOL,argumentsDelta:args};
      yield {type:'block-end',index:0,block:{type:'tool-call',id,name:STRUCTURED_OUTPUT_TOOL,arguments:args}};
      yield {type:'finish',reason:{kind:'tool-calls'}};
    }
  }
  try {
    await mountAgentLoopTestDependencies(ctx,{tools:{mode:'native'},workingDirectory:true});
    const harness=await mountAgentLoopTestHarness(ctx);
    ctx.llm.registerAdapter(['native-stage-test'],new Structured());
    await ctx.plugin(Subagents);
    await ctx.plugin(Spawn);
    await ctx.plugin(Research,{projectsDir:path.join(os.tmpdir(),`native-structured-${Date.now()}`)});
    const owner=await harness.create(SessionId('structured-owner'),{provider:'native-stage-test',model:'scripted'});
    const result=await ctx.researchStudio.adapter.dispatchStage({sessionId:owner.id,stage:'review',phase:'critique',prompt:'Inspect and return ok.',packetSchema:{type:'object',properties:{ok:{type:'boolean'}},required:['ok'],additionalProperties:false},snapshot:{},signal:AbortSignal.timeout(5000)});
    assert.deepEqual(result.ok,true);
    assert.equal(result.model.observed.provider,'native-stage-test');
    assert.ok(streams>0);
  } finally {await ctx.fiber.dispose();}
});

for (const initializeAfterStart of [false,true])
test(`actual SDK external ordinary child blocks Research reservation until end, late observer=${initializeAfterStart}`,async(t)=>{
 const {default:Subagents}=await import('@deepseek-ai/dsh-subagent');
 const {createNativeExecution}=await import('../src/native-execution.js');
 const ctx=new Context();let runner,activation,finish,recoveryQuery;
 try {
  await mountAgentLoopTestDependencies(ctx,{tools:{mode:'native'},workingDirectory:true});
  const harness=await mountAgentLoopTestHarness(ctx);
  await ctx.plugin(Subagents);
  const owner=await harness.create(SessionId('ordinary-external-owner'),{provider:'fixture',model:'fixture'});
  t.mock.method(ctx.sessions,'flush',async()=>true);
  if (!initializeAfterStart) {
    // Isolate the live event tracker from the separate late-observer recovery
    // query. The external activation still publishes genuine SDK lifecycle edges.
    t.mock.method(ctx.subagents,'waitForTreeWork',async()=>false);
    runner=createNativeExecution(ctx);
  }
  ctx.subagents.registerProvider({name:'ordinary-external-fixture',inheritsParentContext:false,capabilities:{agentOptions:false,outputSchema:false,depthLimit:false},
   start:async()=>({id:SessionId('ordinary-external-child'),result:new Promise(resolve=>finish=resolve),dispose:async()=>{finish({stopReason:'cancelled',output:[]});}})});
  activation=await ctx.subagents.startActivation({provider:'ordinary-external-fixture',label:'ordinary external',parent:owner,prompt:[{type:'text',text:'Remain pending until this test completes.'}],signal:new AbortController().signal,delivery:'caller'});
  if (initializeAfterStart) {
    const query=ctx.subagents.waitForTreeWork.bind(ctx.subagents);
    recoveryQuery=t.mock.method(ctx.subagents,'waitForTreeWork',query);
    runner=createNativeExecution(ctx);
  }
  assert.equal(ctx.agents.get(activation.childId),undefined,'external work is absent from the local agents list');
  await assert.rejects(runner.reserveRun({agent:owner,projectId:'p',runId:'r'}),/active ordinary work/);
  await assert.rejects(runner.reserveRun({agent:owner,projectId:'p',runId:'r'}),/active ordinary work/);
  if (recoveryQuery) assert.equal(recoveryQuery.mock.callCount(),1,'repeated refusals share one non-cancellable SDK observation');
  finish({stopReason:'completed',output:[]});await activation.result;
  await runner.reserveRun({agent:owner,projectId:'p',runId:'r'});
  await runner.releaseRun(owner.id,'r','p');
 } finally {await activation?.dispose();await runner?.dispose();await ctx.fiber.dispose();}
});

test('real mounted host preserves STORE_LOCKED recovery failure instead of masking it as disposed', async () => {
  const { createResearchService } = await import('../src/service.js');
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'research-locked-startup-'));
  const root = path.join(dir, 'research');
  const owner = await createResearchService({ root });
  const ctx = new Context();
  try {
    await mountAgentLoopTestDependencies(ctx, { tools: { mode: 'native' }, workingDirectory: true });
    await ctx.plugin(Research, { projectsDir: root });
    await assert.rejects(ctx.researchStudio.service.list(), error => error.code === 'STORE_LOCKED' && /active owner/.test(error.message));
    await assert.rejects(ctx.researchStudio.service.list(), error => error.code === 'STORE_LOCKED');
    assert.deepEqual(await owner.list(), [], 'failed contender leaves the original store owner operational');
  } finally {
    await ctx.fiber.dispose();
    await owner.dispose();
    await fs.rm(dir, { recursive: true, force: true });
  }
});
