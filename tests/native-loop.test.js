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
    await ctx.plugin(Research, { projectsDir: path.join(dir, "research") });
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
