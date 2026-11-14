import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import React from "react";
import { createRoot } from "react-dom/client";
import { act } from "react";
import { Simulate } from "react-dom/test-utils";
import { JSDOM } from "jsdom";

test("native factory renders project evidence and persistent chat without executing research", async (t) => {
  const dom = new JSDOM('<div id="root"></div>', { url: "http://localhost/" });
  globalThis.window = dom.window;
  globalThis.document = dom.window.document;
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  let factory;
  const slots = {};
  dom.window.__ModuleLoader__ = {
    load(x) {
      factory = x.factory;
    },
  };
  const requests = [];
  let failChatOnce = false;
  let releaseSlow;
  const slow = new Promise((resolve) => {
    releaseSlow = resolve;
  });
  const project = {
    id: "p",
    title: "Study",
    question: "Why?",
    cwd: "/tmp",
    sessionId: "s",
    revision: 1,
    status: "ready",
    stage: "protocol",
    runs: [
      { id: "r", status: "complete", attempts: [], stage: "protocol" },
      { id: "r2", status: "paused", attempts: [], stage: "review" },
    ],
    activeRunId: "r",
    files: [
      { path: "sources/paper draft.txt", stage: "protocol" },
      { path: "experiments/e/receipt.json", kind: "experiment", runId: "r" },
    ],
    fileVersions: [
      { path: "sources/paper draft.txt", stage: "protocol" },
      {
        path: "sources/paper draft.txt",
        stage: "protocol",
        sha256: "version-123",
        runId: "r",
      },
    ],
    sources: [],
    ideas: [],
    events: [
      {
        id: "event-1",
        stage: "protocol",
        status: "complete",
        detail: { decision: "Keep the split", checks: ["source reviewed"] },
      },
    ],
    experiments: [
      {
        id: "trial-1",
        runId: "r",
        stage: "full",
        status: "complete",
        dataset: "set-a",
        split: "dev",
        seed: 0,
        benchmarkId: "bench",
        metrics: [{ name: "accuracy", value: 0.8 }],
      },
    ],
    protocol: { metrics: [{ name: "accuracy", direction: "maximize" }] },
    audits: [],
    exports: [],
  };
  globalThis.fetch = async (_url, opts) => {
    const body = JSON.parse(opts.body);
    requests.push(body);
    if (body.operation === "chat" && failChatOnce) { failChatOnce = false; throw new Error("simulated uncertain transport"); }
    if (body.operation === "artifact" && body.path === "sources/slow.txt")
      await slow;
    return {
      ok: true,
      json: async () => ({
        ok: true,
        value:
          body.operation === "list"
            ? { projects: [project], defaultCwd: "/tmp" }
            : body.operation === "load" || body.operation === "command"
              ? project
              : body.operation === "messages"
                ? {
                    messages: [
                      {
                        id: "u",
                        role: "user",
                        text: '[Research context {"projectId":"p"}]\nMy question',
                      },
                      {
                        id: "m",
                        role: "assistant",
                        text: "Evidence [paper](research:sources/paper%20draft.txt#L2) [slow](research:sources/slow.txt) [figure](research:figures/curve.png) <img src=x onerror=alert(1)>",
                      },
                    ],
                    running: false,
                    tools: [],
                  }
                : body.operation === "artifact"
                  ? {
                      path: body.path,
                      content:
                        body.path === "figures/curve.png"
                          ? "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII="
                          : "Source text",
                      encoding:
                        body.path === "figures/curve.png" ? "base64" : "utf8",
                      hash: "historical-hash",
                      revision: 7,
                      mime:
                        body.path === "figures/curve.png"
                          ? "image/png"
                          : "text/plain",
                    }
                  : {},
      }),
    };
  };
  vm.runInThisContext(
    fs.readFileSync(new URL("../client.js", import.meta.url), "utf8"),
  );
  const plugin = factory((x) => (x === "react" ? React : null));
  plugin.apply({
    slots: {
      inject(_n, fn) {
        fn();
      },
      register(spec, component) {
        slots[spec.key || spec.id] = component;
      },
    },
    layout: { selectPanel() {} },
    sessions: {
      list: { getSnapshot: () => ({ byId: {} }), subscribe: () => () => {} },
    },
  });
  const root = createRoot(document.getElementById("root"));
  t.after(async () => {
    await act(async () => root.unmount());
    dom.window.close();
  });
  await act(async () => {
    root.render(React.createElement(slots["research-studio"]));
    await new Promise((r) => setTimeout(r, 20));
  });
  assert.match(document.body.textContent, /Study/);
  // A project explorer exposes nested files through their folder disclosures.
  for (let depth = 0; depth < 20; depth++) {
    const closed = document.querySelector('.rs-tree-folder-toggle[aria-expanded="false"]');
    if (!closed) break;
    await act(async () => closed.click());
  }
  assert.ok(
    [...document.querySelectorAll(".rs-tree-open")].some((b) =>
      b.getAttribute("aria-label").includes("experiments/e/receipt.json"),
    ),
    "registered experiment evidence remains reachable through the project hierarchy",
  );
  assert.match(document.body.textContent, /Evidence/);
  const evidenceRoute = [
    ...document.querySelectorAll(".rs-mobile-nav button"),
  ].find((b) => b.textContent === "Evidence");
  await act(async () => evidenceRoute.click());
  assert.equal(document.querySelector(".rs").dataset.mobile, "evidence");
  const evidence = document.querySelector(
    '[aria-label="Open evidence experiments/e/receipt.json, run r"]',
  );
  assert.ok(evidence);
  assert.equal(
    evidence.querySelector(".rs-file-name").textContent,
    "receipt.json",
  );
  assert.equal(evidence.title, "experiments/e/receipt.json · run r");
  const historical = document.querySelector(
    '[aria-label="Open evidence sources/paper draft.txt, version version-123, run r"]',
  );
  assert.ok(historical, "historical versions remain individually reachable");
  await act(async () => {
    historical.click();
    await new Promise((r) => setTimeout(r, 10));
  });
  assert.ok(
    requests.some(
      (r) => r.operation === "artifact" && r.hash === "version-123",
    ),
  );
  await act(async () => {
    evidence.click();
    await new Promise((r) => setTimeout(r, 10));
  });
  assert.equal(document.querySelector(".rs").dataset.mobile, "report");
  assert.match(
    document.querySelector('[aria-label="Source identity"]').textContent,
    /Run r/,
  );
  assert.ok(
    requests.some(
      (r) =>
        r.operation === "artifact" && r.path === "experiments/e/receipt.json",
    ),
  );
  const navigate = async (name) =>
    act(async () =>
      [...document.querySelectorAll(".rs-nav")]
        .find((b) => b.textContent === name)
        .click(),
    );
  await navigate("Trajectory");
  const record = [...document.querySelectorAll(".rs-main details")].find((d) =>
    d.querySelector(":scope > summary")?.textContent.includes("protocol"),
  );
  assert.ok(record);
  await act(async () => record.querySelector(":scope > summary").click());
  assert.equal(record.open, true);
  assert.match(record.textContent, /Keep the split/);
  assert.match(record.textContent, /source reviewed/);
  assert.ok(
    [...record.querySelectorAll("summary")].some(
      (x) => x.textContent === "Advanced: raw JSON",
    ),
  );
  await navigate("Experiments");
  assert.match(
    document.querySelector('[aria-label="Experiment records"]').textContent,
    /accuracy: 0.8 \(maximize\)/,
  );
  assert.match(
    document.querySelector('[aria-label="Experiment records"]').textContent,
    /Not recorded/,
  );
  await navigate("Overview");
  assert.match(document.body.textContent, /My question/);
  assert.doesNotMatch(document.body.textContent, /Research context/);
  const citation = [...document.querySelectorAll("button")].find(
    (b) => b.textContent === "paper",
  );
  assert.ok(citation);
  await act(async () => {
    citation.click();
    await new Promise((r) => setTimeout(r, 10));
  });
  assert.match(document.body.textContent, /Source text/);
  assert.match(
    document.querySelector('[aria-label="Source identity"]').textContent,
    /historical-hash.*Revision 7/,
  );
  assert.match(document.body.textContent, /Evidence/);
  const slowCitation = [...document.querySelectorAll("button")].find(
    (b) => b.textContent === "slow",
  );
  await act(async () => {
    slowCitation.click();
    citation.click();
    await new Promise((r) => setTimeout(r, 10));
  });
  await act(async () => {
    releaseSlow();
    await new Promise((r) => setTimeout(r, 10));
  });
  assert.ok(
    document
      .querySelector(".rs-preview")
      .textContent.includes("sources/paper draft.txt"),
  );
  assert.ok(
    !document
      .querySelector(".rs-preview")
      .textContent.includes("sources/slow.txt"),
  );
  assert.equal(document.querySelector("img"), null);
  const runSelect = document.querySelector('[aria-label="Run"]');
  await act(async () => {
    runSelect.value = "r2";
    runSelect.dispatchEvent(new dom.window.Event("change", { bubbles: true }));
  });
  const composer = document.querySelector(
    '[aria-label="Message research assistant"]',
  );
  await act(async () => {
    composer.value = "Explain this";
    Simulate.change(composer);
  });
  const send = [...document.querySelectorAll("button")].find(
    (b) => b.textContent === "Send",
  );
  await act(async () => {
    send.click();
    await new Promise((r) => setTimeout(r, 10));
  });
  const chat = requests.find((x) => x.operation === "chat");
  assert.equal(chat.runId, "r2");
  assert.equal(chat.stage, "review");
  assert.equal(chat.artifact, "sources/paper draft.txt");
  assert.equal(chat.artifactHash, "historical-hash");
  assert.equal(chat.artifactRevision, 7);
  assert.equal(chat.artifactLine, "L2");
  assert.ok(!requests.some((x) => x.operation === "command"));
  const figureLink = [...document.querySelectorAll("button")].find(
    (b) => b.textContent === "figure",
  );
  await act(async () => {
    figureLink.click();
    await new Promise((r) => setTimeout(r, 10));
  });
  const figure = document.querySelector(".rs-preview img");
  assert.ok(figure);
  assert.equal(figure.alt, "figures/curve.png");
  assert.ok(figure.src.startsWith("blob:"));
  assert.match(
    document.querySelector('[aria-label="Research assistant"]').textContent,
    /Evidence/,
  );
  await act(async () => [...document.querySelectorAll(".rs-document-tabs button")].find(b=>b.textContent==="Workspace").click());
  // Explicit historical source context overrides the newer run selector.
  await act(async () => {
    document.querySelector('[aria-label="Open evidence sources/paper draft.txt, version version-123, run r"]').click();
    await new Promise(r=>setTimeout(r,10));
  });
  await act(async () => [...document.querySelectorAll('.rs-preview button')].find(b=>b.textContent.includes('Ask about source')).click());
  const chatsBeforeRemove = requests.filter(x=>x.operation==="chat").length;
  await act(async () => document.querySelector('[aria-label="Remove attached context"]').click());
  assert.equal(requests.filter(x=>x.operation==="chat").length,chatsBeforeRemove,"removing context must never submit a question");
  await act(async () => [...document.querySelectorAll('.rs-preview button')].find(b=>b.textContent.includes('Ask about source')).click());
  await act(async () => {document.querySelector('.rs-compose .rs-primary').click();await new Promise(r=>setTimeout(r,10));});
  const historicalChat=requests.filter(x=>x.operation==="chat").at(-1);
  assert.equal(historicalChat.runId,"r");
  assert.equal(historicalChat.stage,"protocol");
  assert.equal(historicalChat.artifactHash,"historical-hash");
  assert.equal(document.querySelector('[aria-label="Attached research context"]'),null,"successful send clears the attachment for the next fresh draft");
  await act(async () => [...document.querySelectorAll('.rs-document-tabs button')].find(b=>b.textContent==="Workspace").click());
  // Step context is explicit, survives browsing another step, and never executes research.
  await act(async () => document.querySelector('[data-stage="baseline"]').click());
  await act(async () => document.querySelector('.rs-stage-toolbar button').click());
  assert.match(document.querySelector('[aria-label="Attached research context"]').textContent,/baseline/i);
  await act(async () => document.querySelector('[data-stage="full"]').click());
  assert.match(document.querySelector('[aria-label="Attached research context"]').textContent,/baseline/i);
  failChatOnce = true;
  await act(async () => {
    document.querySelector('.rs-compose .rs-primary').click();
    await new Promise(r=>setTimeout(r,10));
  });
  assert.match(document.body.textContent,/Message outcome may be uncertain/);
  const uncertainChat = requests.filter(x=>x.operation==="chat").at(-1);
  await act(async () => document.querySelector('[data-stage="draft"]').click());
  await act(async () => {
    document.querySelector('.rs-compose .rs-primary').click();
    await new Promise(r=>setTimeout(r,10));
  });
  const retriedChat = requests.filter(x=>x.operation==="chat").at(-1);
  assert.equal(retriedChat.requestId, uncertainChat.requestId);
  assert.equal(retriedChat.stage, uncertainChat.stage);
  assert.equal(retriedChat.text, uncertainChat.text);
  const stepChat=requests.filter(x=>x.operation==="chat").at(-1);
  assert.equal(stepChat.stage,"baseline");
  assert.equal(stepChat.runId,"r2");
  assert.equal(stepChat.artifact,undefined);
  assert.ok(!requests.some(x=>x.operation==="command"),"step selection and chat must not schedule execution");
  for (const panel of ["Literature","Ablations","Reviews"]) {
    await navigate(panel);
    assert.ok(document.querySelector(`[aria-label="${panel} evidence"]`));
  }
  await navigate("Overview");
  project.status = "execution_error";
  project.activeRunId = "r2";
  project.runs[1].pendingMatrix = {
    failedCell: { index: 1, receiptId: "bad" },
  };
  await act(async () => {
    await new Promise((r) => setTimeout(r, 900));
  });
  const retry = [...document.querySelectorAll("button")].find(
    (b) => b.textContent === "Retry failed cell",
  );
  assert.ok(retry);
  await act(async () => {
    retry.click();
    await new Promise((r) => setTimeout(r, 10));
  });
  const command = requests.find((x) => x.operation === "command");
  assert.equal(command.command.action, "resume");
  assert.equal(command.command.retryFailed, true);
  project.status = "running";
  delete project.runs[1].pendingMatrix;
  await act(async () => {
    await new Promise((r) => setTimeout(r, 900));
  });
  const pause = [...document.querySelectorAll("button")].find(
    (b) => b.textContent === "Pause",
  );
  await act(async () => {
    pause.click();
    await new Promise((r) => setTimeout(r, 10));
  });
  assert.ok(
    requests.some(
      (x) => x.operation === "command" && x.command.action === "pause",
    ),
  );
  project.status = "ready";
  await act(async () => {
    await new Promise((r) => setTimeout(r, 900));
  });
  const path = document.querySelector('[aria-label="Source path"]');
  await act(async () => {
    path.value = "paper.pdf";
    Simulate.change(path);
  });
  const sourceImport = [...document.querySelectorAll("button")].find(
    (b) => b.textContent === "Import source",
  );
  await act(async () => {
    sourceImport.click();
    await new Promise((r) => setTimeout(r, 10));
  });
  const imported = requests.find(
    (x) => x.operation === "command" && x.command.action === "source_import",
  );
  assert.deepEqual(imported.command.sources, [{ path: "paper.pdf" }]);
  assert.equal(imported.command.expectedRevision, 1);
  await act(async () =>
    [...document.querySelectorAll("button")]
      .find((b) => b.textContent === "Start run")
      .click(),
  );
  const executionSelect = document.querySelector('[aria-label="Research execution"]');
  assert.equal(executionSelect.value, "native");
  assert.deepEqual([...executionSelect.options].map(o=>o.textContent), ["Normal", "Conductor"]);
  await act(async()=>Simulate.change(executionSelect,{target:{value:"conductor"}}));
  assert.equal(
    document.querySelector('[aria-label="Run behavior"]').value,
    "autonomous",
  );
  await act(async () => {
    [...document.querySelectorAll("button")]
      .find((b) => b.textContent === "Start research")
      .click();
    await new Promise((r) => setTimeout(r, 10));
  });
  const startRequest = requests.find(
    (x) => x.operation === "command" && x.command.action === "start",
  );
  assert.equal(startRequest.command.executionBackend, "conductor");
  assert.equal(startRequest.command.executionMode, "autonomous");
  assert.equal(startRequest.command.maxCellCorrections, 2);
  await act(async () => evidenceRoute.click());
  const newProject = [...document.querySelectorAll("button")].find(
    (b) => b.textContent === "New project",
  );
  await act(async () => newProject.click());
  assert.equal(document.querySelector(".rs").dataset.mobile, "report");
  assert.ok(document.querySelector(".rs-main form"));
});

test("Research preset selection opens once after native reveal and disposal cancels pending selection", async () => {
  const dom = new JSDOM("", { url: "http://localhost/" });
  globalThis.window = dom.window;
  let factory;
  dom.window.__ModuleLoader__ = {
    load(x) {
      factory = x.factory;
    },
  };
  vm.runInThisContext(
    fs.readFileSync(new URL("../client.js", import.meta.url), "utf8"),
  );
  let snapshot = { byId: {} },
    change,
    disposed = false,
    effectCleanup;
  const panels = [];
  const ctx = {
    slots: {
      inject(_n, fn) {
        fn();
      },
      register() {},
    },
    layout: { selectPanel: (p) => panels.push(p) },
    sessions: {
      list: {
        getSnapshot: () => ({ ...snapshot, projectionsBySession: Object.fromEntries(Object.entries(snapshot.byId).map(([id, row]) => [id, { state: "ready", values: row.projectionValues }])) }),
        subscribe(fn) {
          change = fn;
          return () => {
            disposed = true;
          };
        },
      },
    },
    effect(fn) {
      effectCleanup = fn();
    },
  };
  const plugin = factory((x) => (x === "react" ? React : null));
  assert.deepEqual(plugin.inject, [
    "slots",
    "layout",
    "sessions",
    "uiWorkspace",
  ]);
  plugin.apply(ctx);
  snapshot = {
    byId: {
      s: {
        id: "s",
        retainedBy: { mainView: 1 },
        projectionValues: { agentPreset: "research" },
      },
    },
  };
  change();
  panels.push(null);
  await Promise.resolve();
  assert.equal(panels.at(-1), "research-studio");
  panels.length = 0;
  change();
  await Promise.resolve();
  assert.deepEqual(panels, []);
  snapshot = {
    byId: {
      s: {
        id: "s",
        retainedBy: { mainView: 1 },
        projectionValues: { agentPreset: "standard" },
      },
    },
  };
  change();
  snapshot = {
    byId: {
      s: {
        id: "s",
        retainedBy: { mainView: 1 },
        projectionValues: { agentPreset: "research" },
      },
    },
  };
  change();
  await Promise.resolve();
  assert.deepEqual(panels, ["research-studio"]);
  snapshot = {
    byId: {
      other: {
        id: "other",
        retainedBy: { mainView: 1 },
        projectionValues: { agentPreset: "research" },
      },
    },
  };
  change();
  effectCleanup();
  await Promise.resolve();
  assert.deepEqual(panels, ["research-studio"]);
  assert.equal(disposed, true);
  dom.window.close();
});

test("explicit project selection reopens workbench after same-session and changed-session navigation", async (t) => {
  const dom = new JSDOM('<div id="root"></div>', { url: "http://localhost/" });
  globalThis.window = dom.window;
  globalThis.document = dom.window.document;
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  let factory, main;
  const effects = [],
    listeners = new Set(),
    panels = [];
  let current = "s1";
  const projects = ["1", "2"].map((n) => ({
    id: "p" + n,
    sessionId: "s" + n,
    title: "Project " + n,
    question: "Why?",
    revision: 1,
    status: "ready",
    files: [],
    runs: [],
  }));
  globalThis.fetch = async (_url, options) => {
    const b = JSON.parse(options.body);
    return {
      ok: true,
      json: async () => ({
        ok: true,
        value:
          b.operation === "list"
            ? { projects, defaultCwd: "/tmp" }
            : b.operation === "load"
              ? projects.find((p) => p.id === b.projectId)
              : { messages: [], tools: [] },
      }),
    };
  };
  dom.window.__ModuleLoader__ = { load: (x) => (factory = x.factory) };
  vm.runInThisContext(
    fs.readFileSync(new URL("../client.js", import.meta.url), "utf8"),
  );
  const ctx = {
    slots: {
      inject: (_n, fn) => fn(),
      register: (s, c) => {
        if (s.name === "main") main = c;
      },
    },
    layout: { selectPanel: (p) => panels.push(p) },
    sessions: {
      list: {
        getSnapshot: () => ({
          projectionsBySession: { [current]: { state: "ready", values: { agentPreset: "research" } } },
          byId: {
            [current]: {
              id: current,
              retainedBy: { mainView: 1 },
              projectionValues: { agentPreset: "research" },
            },
          },
        }),
        subscribe: (fn) => {
          listeners.add(fn);
          return () => listeners.delete(fn);
        },
      },
    },
    effect: (fn) => effects.push(fn()),
    uiWorkspace: {
      openSession: (s) => {
        current = s;
        for (const fn of listeners) fn();
        panels.push(null);
      },
    },
  };
  factory((x) => (x === "react" ? React : null)).apply(ctx);
  const root = createRoot(document.getElementById("root"));
  t.after(async () => {
    await act(async () => root.unmount());
    effects.forEach((fn) => fn?.());
    dom.window.close();
  });
  await act(async () => {
    root.render(React.createElement(main));
    await new Promise((r) => setTimeout(r, 20));
  });
  for (const target of ["p1", "p2"]) {
    panels.length = 0;
    await act(async () => {
      const select = document.querySelector('[aria-label="Project"]');
      select.value = target;
      Simulate.change(select);
      await new Promise((r) => setTimeout(r, 20));
    });
    assert.equal(panels.at(-1), "research-studio");
    assert.equal(current, projects.find((p) => p.id === target).sessionId);
  }
});

test('alpha.3 Research selection refreshes full projections and ignores stale summary preset hints', async () => {
  const dom = new JSDOM('', { url: 'http://localhost/' });
  globalThis.window = dom.window;
  let factory, change, cleanup, refreshes = 0;
  const panels = [];
  const row = { id: 's', retainedBy: { mainView: 1 }, projectionValues: { agentPreset: 'research' } };
  let snapshot = { byId: { s: row }, projectionsBySession: {} };
  dom.window.__ModuleLoader__ = { load: value => factory = value.factory };
  vm.runInThisContext(fs.readFileSync(new URL('../client.js', import.meta.url), 'utf8'));
  const ctx = {
    slots: { inject: (_name, fn) => fn(), register() {} },
    layout: { selectPanel: panel => panels.push(panel) },
    sessions: {
      list: { getSnapshot: () => snapshot, subscribe: fn => { change = fn; return () => {}; } },
      refreshProjections: async sessionId => { assert.equal(sessionId, 's'); refreshes++; },
    },
    effect: fn => cleanup = fn(),
  };
  try {
    factory(name => name === 'react' ? React : null).apply(ctx);
    await Promise.resolve();
    assert.deepEqual(panels, [], 'summary-only preset must not select Research');
    assert.equal(refreshes, 1, 'selected cold session needs a passive projection refresh');
    snapshot = { ...snapshot, projectionsBySession: { s: { state: 'ready', values: { agentPreset: 'research', cwd: '/tmp/study' } } } };
    change();
    await Promise.resolve();
    assert.deepEqual(panels, ['research-studio']);
    snapshot = { ...snapshot, projectionsBySession: { s: { state: 'migration-required', values: { agentPreset: 'research' } } } };
    change();
    snapshot = { ...snapshot, projectionsBySession: { s: { state: 'ready', values: { agentPreset: 'research' } } } };
    change();
    cleanup();
    await Promise.resolve();
    assert.deepEqual(panels, ['research-studio'], 'dispose fences a pending full-projection selection');
  } finally { cleanup?.(); dom.window.close(); }
});
