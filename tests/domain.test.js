import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { createResearchService } from "../src/service.js";
import { assertObjectJsonSchema } from "@deepseek-ai/dsh-tools";

const conferenceManuscript = `# A controlled toy method study

## Abstract
We evaluate a deliberately synthetic method with measured toy accuracy of 0.75.
## Introduction
This controlled fixture checks research workflow mechanics, not scientific novelty.
## Method
The proposed toy method uses a fixed threshold and records its executed code.
## Experiments
The declared toy inputs and evaluation split remain fixed for each comparison.
## Results
The synthetic toy method achieves measured accuracy of 0.75 in this fixture.
## Conclusion
These results qualify software mechanics and have no general scientific interpretation.
## References
No external works are cited in this controlled fixture.
`;

async function fixture(t, dispatch) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "research-domain-"));
  const cwd = path.join(dir, "work");
  await fs.mkdir(cwd);
  const service = await createResearchService({
    root: path.join(dir, "state"),
    dispatch,
  });
  t.after(async () => {
    await service.dispose();
    await fs.rm(dir, { recursive: true, force: true });
  });
  const project = await service.create({
    title: "Toy",
    question: "Does changing x improve accuracy?",
    cwd,
    sessionId: "session-a",
    policy: { seedPoolSize: 2, maxExperimentRounds: 1 },
  });
  return {
    service,
    project,
    dir,
    cwd,
    command: async (action, data = {}) => {
      const p = await service.load(project.id);
      return service.command(p.id, {
        action,
        expectedRevision: p.revision,
        idempotencyKey: crypto.randomUUID(),
        sessionId: "session-a",
        ...data,
      });
    },
  };
}
async function waitFor(service, id, predicate) {
  for (let i = 0; i < 500; i++) {
    const p = await service.load(id);
    if (predicate(p)) return p;
    await new Promise((r) => setTimeout(r, 10));
  }
  throw Error("controller did not settle");
}

test("commands enforce revision, session ownership, idempotency and reject unknown actions", async (t) => {
  const { service, project } = await fixture(t);
  const c = {
    action: "record",
    expectedRevision: project.revision,
    idempotencyKey: "same-key",
    sessionId: "session-a",
    path: "notes/question.md",
    content: "A question",
  };
  const a = await service.command(project.id, c);
  const b = await service.command(project.id, c);
  assert.equal(a.revision, b.revision);
  await assert.rejects(
    service.command(project.id, { ...c, content: "changed" }),
    { code: "IDEMPOTENCY_CONFLICT" },
  );
  await assert.rejects(
    service.command(project.id, { ...c, idempotencyKey: "new" }),
    { code: "REVISION_CONFLICT" },
  );
  await assert.rejects(
    service.command(project.id, {
      ...c,
      expectedRevision: a.revision,
      idempotencyKey: "wrong-owner",
      sessionId: "session-b",
    }),
    { code: "OWNERSHIP" },
  );
  await assert.rejects(
    service.command(project.id, {
      ...c,
      action: "unknown",
      expectedRevision: a.revision,
      idempotencyKey: "unknown",
    }),
    { code: "INVALID_ACTION" },
  );
  assert.equal(
    (await service.readArtifact(project.id, "notes/question.md")).content,
    "A question",
  );
});

test("path and symlink escapes are refused for writes, reads, imports and project ids", async (t) => {
  const { service, project, command, dir } = await fixture(t);
  await assert.rejects(
    command("record", { path: "../escape", content: "no" }),
    { code: "PATH_ESCAPE" },
  );
  await fs.symlink(dir, path.join(dir, "state", project.id, "escape"));
  await assert.rejects(command("record", { path: "escape/x", content: "no" }), {
    code: "PATH_ESCAPE",
  });
  await assert.rejects(service.readArtifact(project.id, "escape/work"), {
    code: "PATH_ESCAPE",
  });
  await assert.rejects(
    command("import", { sources: [{ path: "/etc/passwd" }] }),
    { code: "PATH_ESCAPE" },
  );
  await assert.rejects(service.load("../work"), { code: "INVALID_ID" });
});

test("durable journal repairs missing manifest and ignores only a torn last journal record", async (t) => {
  const { service, project, command, dir } = await fixture(t);
  const updated = await command("record", {
    path: "notes/a.md",
    content: "durable",
  });
  await service.dispose();
  await fs.writeFile(
    path.join(dir, "state", project.id, "research.json"),
    "bad snapshot",
  );
  await fs.appendFile(
    path.join(dir, "state", project.id, "events.jsonl"),
    "{torn",
  );
  const reopened = await createResearchService({
    root: path.join(dir, "state"),
  });
  t.after(async () => {
    await reopened.dispose();
  });
  assert.equal((await reopened.load(project.id)).revision, updated.revision);
  assert.equal(
    (await reopened.readArtifact(project.id, "notes/a.md")).content,
    "durable",
  );
  await reopened.dispose();
});

test("start requires dispatcher and persisted session", async (t) => {
  const { command } = await fixture(t);
  await assert.rejects(command("start"), { code: "DISPATCH_UNAVAILABLE" });
});

test("malformed stage output exhausts format retries without consuming scientific rounds", async (t) => {
  let count = 0;
  const { service, project, command } = await fixture(t, async () => {
    count++;
    return { verdict: "Good" };
  });
  await command("start");
  const p = await waitFor(
    service,
    project.id,
    (p) => p.status === "execution_error",
  );
  assert.equal(count, 3);
  assert.equal(p.runs[0].counters.experimentRounds, 0);
  assert.equal(p.runs[0].terminalReason, "execution_error");
  assert.equal(p.ideas.length, 0);
});

test("pause stops admitting stages, resume continues and cancel ignores late model packets", async (t) => {
  let release;
  let calls = 0;
  const { service, project, command } = await fixture(t, async () => {
    calls++;
    return new Promise((r) => {
      release = r;
    });
  });
  await command("start");
  await waitFor(
    service,
    project.id,
    (p) => p.runs[0]?.attempts.length === 1 && calls === 1,
  );
  await command("pause");
  release({
    protocol: {
      metrics: [{ name: "accuracy", direction: "maximize", tolerance: 0 }],
      dataset: "toy",
      split: "heldout",
    },
    evidence: [],
  });
  await waitFor(service, project.id, (p) => p.status === "paused");
  assert.equal(calls, 1);
  await command("resume");
  await waitFor(
    service,
    project.id,
    (p) => p.runs[0]?.attempts.length === 2 && calls === 2,
  );
  let cancelSettled = false;
  const cancellation = command("cancel").then((value) => {
    cancelSettled = true;
    return value;
  });
  await new Promise((r) => setTimeout(r, 30));
  assert.equal(cancelSettled, false);
  release({
    limitations: [
      {
        id: "l1",
        text: "limit",
        source: "sources/paper.txt",
        excerpt: "limit",
        verified: true,
      },
    ],
    expand: false,
    evidence: [],
  });
  await cancellation;
  const p = await waitFor(service, project.id, (p) => p.status === "cancelled");
  assert.equal(p.stage, "limitations");
  assert.equal(p.stages.length, 1);
});

test("scientific Good requires matching real receipts; arbitrary agent verdict is execution error", async (t) => {
  const { service, project, command } = await fixture(t, async ({ stage }) =>
    stage === "protocol"
      ? {
          protocol: {
            metrics: [
              { name: "accuracy", direction: "maximize", tolerance: 0 },
            ],
            dataset: "toy",
            split: "test",
          },
          evidence: [],
        }
      : stage === "limitations"
        ? {
            limitations: [
              {
                id: "l",
                text: "small sample",
                source: "sources/source.txt",
                excerpt: "small sample",
                verified: true,
              },
            ],
            expand: false,
            evidence: ["sources/source.txt"],
          }
        : stage === "seeds"
          ? {
              ideas: [0, 1].map((i) => ({
                id: `seed${i}`,
                hypothesis: `Hypothesis ${i}`,
                mechanism: "Change parameter",
                novelty: {
                  score: 8 - i,
                  rationale: "distinct",
                  references: [
                    {
                      title: "A",
                      url: "https://example.org/a",
                      retrievedAt: "2026-11-02",
                      artifact: "sources/source.txt",
                    },
                    {
                      title: "B",
                      url: "https://example.org/b",
                      retrievedAt: "2026-11-02",
                      artifact: "sources/source.txt",
                    },
                  ],
                },
              })),
              evidence: ["sources/source.txt"],
            }
          : { verdict: "Good", rationale: "trust me", experimentIds: ["fake"] },
  );
  await command("record", {
    path: "sources/source.txt",
    content: "small sample",
  });
  await command("start");
  const p = await waitFor(
    service,
    project.id,
    (p) => p.status === "execution_error",
  );
  assert.equal(p.stage, "baseline");
  assert.equal(p.ideas.filter((i) => i.status === "successful").length, 0);
});

test("parallel revision commands serialize so exactly one mutation wins", async (t) => {
  const { service, project } = await fixture(t);
  const results = await Promise.allSettled(
    [0, 1].map((i) =>
      service.command(project.id, {
        action: "record",
        expectedRevision: project.revision,
        idempotencyKey: `key${i}`,
        sessionId: "session-a",
        path: `notes/${i}`,
        content: "x",
      }),
    ),
  );
  assert.equal(results.filter((r) => r.status === "fulfilled").length, 1);
  assert.equal(
    results.find((r) => r.status === "rejected").reason.code,
    "REVISION_CONFLICT",
  );
});

test("source import preserves provenance and exports retain real artifacts and tamper detection", async (t) => {
  const { service, project, command, cwd, dir } = await fixture(t);
  await fs.writeFile(path.join(cwd, "paper.txt"), "prior evidence");
  await command("import", {
    sources: [{ path: "paper.txt", title: "Existing paper", kind: "paper" }],
  });
  let p = await service.load(project.id);
  assert.equal(p.sources.length, 1);
  assert.equal(p.ideas.length, 0);
  assert.equal(p.sources[0].origin, "imported");
  p = await command("export");
  assert.equal(p.exports.length, 1);
  assert.equal(p.integrity, "unverified");
  const bundle = JSON.parse(
    (await service.readArtifact(project.id, p.exports[0].path)).content,
  );
  assert.ok(bundle.files.some((f) => f.path.startsWith("sources/")));
  await fs.writeFile(
    path.join(dir, "state", project.id, p.sources[0].artifact),
    "tampered",
  );
  await assert.rejects(command("export"), { code: "ARTIFACT_TAMPERED" });
});

function sourcePacket(stage) {
  if (stage === "protocol")
    return {
      protocol: {
        dataset: "toy-v1",
        split: "test",
        metrics: [
          { name: "accuracy", direction: "maximize", tolerance: 0.001 },
        ],
      },
      evidence: [],
    };
  if (stage === "limitations")
    return {
      limitations: [
        {
          id: "limit",
          text: "small sample",
          source: "sources/paper.txt",
          excerpt: "small sample",
          verified: true,
        },
      ],
      expand: true,
      evidence: ["sources/paper.txt"],
    };
  if (stage === "seeds")
    return {
      ideas: [0, 1].map((i) => ({
        id: `seed-${i}`,
        hypothesis: `Hypothesis ${i}`,
        mechanism: "Change parameter",
        novelty: {
          score: 8 - i,
          rationale: "Different parameter",
          references: [
            {
              title: "Reference A",
              url: "https://example.org/a",
              retrievedAt: "2026-11-02",
              artifact: "sources/paper.txt",
            },
            {
              title: "Reference B",
              url: "https://example.org/b",
              retrievedAt: "2026-11-02",
              artifact: "sources/paper.txt",
            },
          ],
        },
      })),
      evidence: ["sources/paper.txt"],
    };
}
function toyExperiment(score) {
  return {
    argv: [
      process.execPath,
      "-e",
      `console.log(JSON.stringify({accuracy:${score}}))`,
    ],
    inputs: { code: ["code.js"], evaluator: ["eval.js"], data: ["data.json"] },
    seed: 1,
  };
}
async function scientificFixture(t, handler, policy = {}) {
  let fixtureData;
  const f = await fixture(t, async (ctx) => {
    const simple = sourcePacket(ctx.stage);
    if (ctx.stage === "seeds" && ctx.snapshot.policy.seedPoolSize !== 2) {
      const base = simple.ideas[0];
      simple.ideas = Array.from(
        { length: ctx.snapshot.policy.seedPoolSize },
        (_, i) => ({
          ...structuredClone(base),
          id: `seed-${i}`,
          hypothesis: `Hypothesis ${i}`,
          novelty: { ...structuredClone(base.novelty), score: 8 - i / 10 },
        }),
      );
    }
    const packet = simple ?? (await handler(ctx, fixtureData));
    if (ctx.phase === "critique") {
      delete packet.experiments;
      delete packet.artifacts;
      packet.experimentIds = ctx.executionReceipts.map((e) => e.id);
      if (packet.components)
        packet.components = packet.components.map((c) => ({
          ...c,
          experimentId: ctx.executionReceipts[0].id,
        }));
    }
    return packet;
  });
  fixtureData = f;
  await fs.writeFile(path.join(f.cwd, "code.js"), "// model");
  await fs.writeFile(path.join(f.cwd, "eval.js"), "// frozen evaluator");
  await fs.writeFile(path.join(f.cwd, "data.json"), "[1,2,3]");
  await f.command("record", {
    path: "sources/paper.txt",
    content: "small sample; Reference A; Reference B",
  });
  if (Object.keys(policy).length) {
    // Policy is fixed at project creation, create a second bounded project.
    const old = f.project;
    f.project = await f.service.create({
      title: "bounded",
      question: "Toy full lifecycle",
      cwd: f.cwd,
      sessionId: "session-bound",
      policy: { seedPoolSize: 2, ...policy },
    });
    f.command = async (action, data = {}) => {
      const p = await f.service.load(f.project.id);
      return f.service.command(p.id, {
        action,
        expectedRevision: p.revision,
        idempotencyKey: crypto.randomUUID(),
        sessionId: "session-bound",
        ...data,
      });
    };
    await f.command("record", {
      path: "sources/paper.txt",
      content: "small sample; Reference A; Reference B",
    });
  }
  return f;
}
const trial = (ctx, verdict = "Good", score = 0.7) => ({
  verdict,
  rationale: "Measured toy accuracy comparison",
  ideaId: ctx.snapshot.runs.at(-1).currentIdeaId,
  experiments: [toyExperiment(score)],
  experimentIds: ["$new"],
  evidence: ["sources/paper.txt"],
});

test("bounded no-good run evaluates distinct initial seeds, exhausts engineering retries and never scales up", async (t) => {
  const calls = [];
  const f = await scientificFixture(t, async (ctx) => {
    if (ctx.phase !== "critique") calls.push(ctx.stage);
    if (ctx.stage === "baseline") return trial(ctx, "Good", 0.5);
    if (ctx.stage === "subset") return trial(ctx, "Engineer", 0.5);
    throw Error("Unexpected scale-up");
  });
  await f.command("start");
  const p = await waitFor(
    f.service,
    f.project.id,
    (p) => p.status === "exhausted",
  );
  assert.equal(calls.filter((s) => s === "subset").length, 6);
  assert.equal(calls.filter((s) => s === "full").length, 0);
  assert.equal(p.runs[0].counters.limitationRounds, 16);
  assert.equal(p.runs[0].counters.experimentRounds, 1);
  assert.equal(p.runs[0].terminalReason, "no_successful_idea");
  assert.equal(
    p.ideas.filter((i) => i.status === "engineering_exhausted").length,
    2,
  );
});

test("full lifecycle preserves best after failed refinement, bounds review, exports inconclusive audits", async (t) => {
  const f = await scientificFixture(t, async (ctx) => {
    const r = ctx.snapshot.runs.at(-1);
    const stage = ctx.stage;
    if (stage === "baseline") return trial(ctx, "Good", 0.5);
    if (["subset", "full"].includes(stage)) return trial(ctx, "Good", 0.75);
    if (stage === "selection")
      return {
        ideaId: ctx.snapshot.ideas.find((i) => i.status === "successful").id,
        metric: "accuracy",
        rubric: "Highest heldout accuracy; tie uses simpler method",
        rationale: "Tied at 0.75",
        evidence: ["sources/paper.txt"],
      };
    if (stage === "ablation") {
      return {
        verdict: "Good",
        rationale: "Component removal reduces accuracy",
        components: [
          { name: "component", removed: true, experimentId: "$new" },
        ],
        experiments: [toyExperiment(0.6)],
        experimentIds: ["$new"],
        evidence: ["sources/paper.txt"],
      };
    }
    if (stage === "draft")
      return {
        artifacts: [
          {
            path: "manuscript/draft.md",
            content: conferenceManuscript,
          },
          { path: "manuscript/method.js", content: "// model" },
        ],
        artifact: "manuscript/draft.md",
        bibliography: [],
        claims: [
          {
            text: "Toy accuracy 0.75",
            codePath: "manuscript/method.js",
            experimentIds: r.bestExperimentIds,
          },
        ],
        evidence: ["sources/paper.txt"],
      };
    if (stage === "review")
      return {
        score: 7,
        issues: [
          { id: "i1", text: "Check sensitivity", experimentRequired: true },
        ],
        evidence: ["manuscript/draft.md"],
      };
    if (stage === "rebuttal")
      return {
        bibliography: [],
        claims: ctx.snapshot.manuscript.claims,
        artifact: "manuscript/draft.md",
        experiments: [toyExperiment(0.75)],
        experimentIds: ["$new"],
        changes: [
          {
            issueId: "i1",
            path: "manuscript/draft.md",
            experimentIds: ["$new"],
          },
        ],
        evidence: ["manuscript/draft.md"],
      };
    if (stage === "meta_review")
      return {
        decision: "refine",
        rationale: "Try changed parameter",
        evidence: ["manuscript/draft.md"],
      };
    if (stage === "meta_refinement") return trial(ctx, "Bad", 0.6);
    if (stage === "audit")
      return {
        reports: ["reproduction", "specification", "references", "method"].map(
          (dimension) => ({
            dimension,
            status: "inconclusive",
            engine: "toy deterministic review",
            evidence: ["manuscript/draft.md"],
          }),
        ),
        evidence: ["manuscript/draft.md"],
      };
    throw Error(stage);
  });
  await f.command("start");
  const p = await waitFor(f.service, f.project.id, (p) =>
    ["completed_unverified", "execution_error"].includes(p.status),
  );
  assert.equal(
    p.status,
    "completed_unverified",
    JSON.stringify(p.runs[0].error),
  );
  const r = p.runs[0];
  assert.equal(r.counters.reviewRounds, 2);
  assert.equal(r.counters.metaRefinements, 1);
  assert.equal(r.refinementFailures.length, 1);
  assert.notEqual(r.bestIdeaId, r.currentIdeaId);
  for (const e of p.experiments.filter((e) =>
    ["ablation", "rebuttal", "meta_refinement"].includes(e.stage),
  )) {
    assert.equal(e.ideaId, r.bestIdeaId);
    assert.equal(e.methodRevision, e.stage === "meta_refinement" ? 1 : 0);
    assert.deepEqual(e.parentExperimentIds, r.bestExperimentIds);
  }

  assert.equal(r.bestExperimentIds.length, 1);
  assert.equal(r.metaDecision, "exhausted_previous_best_preserved");
  assert.equal(p.audits.length, 4);
  assert.equal(p.integrity, "unverified");
  assert.equal(p.exports.length, 1);
  const automaticManifest = JSON.parse(
    (await f.service.readArtifact(p.id, p.exports[0].path)).content,
  );
  assert.ok(
    automaticManifest.files.some((file) => file.path === "manuscript/draft.md"),
  );
  assert.equal(p.manuscript.formatting.status, "rendered");
  assert.ok(
    automaticManifest.files.some(
      (file) => file.path === "manuscript/conference.pdf",
    ),
  );
  assert.ok(r.selectedCode?.manifestPath);
  assert.ok(
    automaticManifest.files.some(
      (file) => file.path === r.selectedCode.manifestPath,
    ),
  );
  assert.equal(automaticManifest.integrity, "unverified");
  const receipt = p.experiments.find((e) => e.stage === "full");
  await assert.rejects(
    f.command("record", {
      path: `./experiments//${receipt.id}/receipt.json`,
      content: "overwrite",
    }),
    { code: "INVALID_INPUT" },
  );
  assert.equal(
    JSON.parse(
      (
        await f.service.readArtifact(
          p.id,
          `experiments/${receipt.id}/receipt.json`,
        )
      ).content,
    ).receiptHash,
    receipt.receiptHash,
  );
  const exported = await f.command("export");
  assert.equal(exported.integrity, "unverified");
});

test("worker evidence cannot overwrite controller journal or fabricate experiment receipts", async (t) => {
  const { command } = await fixture(t);
  await assert.rejects(
    command("record", { path: "experiments/fake/receipt.json", content: "{}" }),
    { code: "INVALID_INPUT" },
  );
  await assert.rejects(
    command("record", { path: "exports/fake/manifest.json", content: "{}" }),
    { code: "INVALID_INPUT" },
  );
});

test("four bounded experiment rounds evolve from prior traces and preserve eight distinct attempts", async (t) => {
  const f = await scientificFixture(
    t,
    async (ctx) => {
      if (ctx.stage === "baseline") return trial(ctx, "Good", 0.5);
      if (ctx.stage === "subset") return trial(ctx, "Bad", 0.4);
      if (ctx.stage === "evolution") {
        const n = ctx.snapshot.runs.at(-1).counters.experimentRounds;
        return {
          ideas: [
            {
              id: `evolved-${n}`,
              hypothesis: "Combine observed failures",
              mechanism: "Change parameter",
              parents: [ctx.snapshot.ideas.find((i) => i.history.length).id],
              novelty: {
                score: 7,
                rationale: "Different parameter",
                references: [
                  {
                    title: "Reference A",
                    url: "https://example.org/a",
                    retrievedAt: "2026-11-02",
                    artifact: "sources/paper.txt",
                  },
                  {
                    title: "Reference B",
                    url: "https://example.org/b",
                    retrievedAt: "2026-11-02",
                    artifact: "sources/paper.txt",
                  },
                ],
              },
            },
          ],
          evidence: ["sources/paper.txt"],
        };
      }
      throw Error(ctx.stage);
    },
    { seedPoolSize: 8, maxExperimentRounds: 4, maxLimitationRounds: 1 },
  );
  // The configured eight-seed pool is intentionally an adaptation, not a paper constant.
  await f.command("start");
  const p = await waitFor(f.service, f.project.id, (p) =>
    ["exhausted", "execution_error"].includes(p.status),
  );
  assert.equal(p.status, "exhausted", JSON.stringify(p.runs[0]?.error));
  assert.equal(p.runs[0].counters.experimentRounds, 4);
  assert.equal(p.ideas.filter((i) => i.history.length).length, 8);
  assert.equal(p.ideas.filter((i) => i.origin === "evolved").length, 3);
});

// These synthetic receipts test only the deterministic pairing validator; real receipts
// and their file/hash verification are exercised by the process/lifecycle tests above.
test("full critic requires every benchmark/seed and refuses evaluator/data mismatch", async () => {
  const { applyPacket } = await import("../src/controller.js");
  const { hash } = await import("../src/store.js");
  const protocol = {
    dataset: "suite",
    split: "test",
    metrics: [{ name: "accuracy", direction: "maximize", tolerance: 0.01 }],
    benchmarks: [
      {
        id: "a",
        dataset: "A",
        split: "test-A",
        scopes: ["subset", "full"],
        seeds: [1, 2],
      },
      { id: "b", dataset: "B", split: "test-B", scopes: ["full"], seeds: [1] },
    ],
  };
  const inputs = {
    code: [{ path: "model", sha256: "code" }],
    evaluator: [{ path: "eval", sha256: "eval" }],
    data: [{ path: "data", sha256: "data" }],
  };
  const baseline = protocol.benchmarks.flatMap((b) =>
    b.seeds.map((seed) => ({
      id: `base-${b.id}-${seed}`,
      projectId: "p",
      runId: "r",
      stage: "baseline",
      benchmarkId: b.id,
      dataset: b.dataset,
      split: b.split,
      seed,
      protocolHash: hash(protocol),
      status: "completed",
      exitCode: 0,
      cleanupVerified: true,
      inputsUnchanged: true,
      inputs,
      metrics: [{ name: "accuracy", direction: "maximize", value: 0.5 }],
    })),
  );
  const candidates = baseline.map((e) => ({
    ...structuredClone(e),
    id: e.id.replace("base", "candidate"),
    stage: "full",
    ideaId: "i",
    metrics: [{ name: "accuracy", direction: "maximize", value: 0.7 }],
  }));
  const state = {
    id: "p",
    activeRunId: "r",
    stage: "full",
    status: "running",
    protocol,
    policy: { maxSuccessfulIdeas: 4, maxExperimentRounds: 1 },
    ideas: [{ id: "i", runId: "r", history: [] }],
    experiments: [...baseline, ...candidates],
    runs: [
      {
        id: "r",
        currentIdeaId: "i",
        engineering: 0,
        queue: [],
        counters: { experimentRounds: 1 },
        baselineExperimentIds: baseline.map((e) => e.id),
      },
    ],
    files: [],
    stages: [],
  };
  const packet = {
    verdict: "Good",
    ideaId: "i",
    rationale: "Paired heldout improvement",
    experimentIds: candidates.map((e) => e.id),
    evidence: [],
  };
  assert.throws(
    () =>
      applyPacket(structuredClone(state), {
        ...packet,
        experimentIds: [candidates[0].id],
      }),
    { code: "INVALID_PACKET" },
  );
  const changed = structuredClone(state);
  changed.experiments.find(
    (e) => e.id === candidates[0].id,
  ).inputs.evaluator[0].sha256 = "changed";
  assert.throws(() => applyPacket(changed, packet), { code: "INVALID_PACKET" });
  const valid = structuredClone(state);
  applyPacket(valid, packet);
  assert.equal(valid.stage, "selection");
  assert.equal(valid.ideas[0].history[0].comparisons.length, 3);
  assert.equal(
    valid.ideas[0].history[0].comparisons[2].baselineExperimentId,
    "base-b-1",
  );
});

test("audit dependencies become stale after code changes and unconfined specification cannot pass", async () => {
  const { invalidate, validateAudit } = await import("../src/controller.js");
  const p = {
    id: "p",
    activeRunId: "r",
    files: [{ path: "review.md", sha256: "x" }],
    experiments: [{ id: "e", integrityEligible: false }],
    runs: [{ id: "r", bestExperimentIds: ["e"] }],
    audits: [],
    reviews: [],
    manuscript: { claims: [] },
  };
  const a = validateAudit(p, {
    dimension: "specification",
    status: "pass",
    engine: "model review",
    evidence: ["review.md"],
    checks: { enforcement: "isolated" },
  });
  assert.equal(a.status, "inconclusive");
  invalidate(p, "code");
  assert.equal(a.status, "stale");
  assert.equal(p.downstreamStale.ablations, true);
  assert.equal(p.integrity, "unverified");
});

test("binary source import preserves bytes and reports PDF extraction result without invented history", async (t) => {
  const f = await fixture(t);
  const pdf = Buffer.from("%PDF-1.4\ninvalid test PDF\n%%EOF\n");
  await fs.writeFile(path.join(f.cwd, "paper.pdf"), pdf);
  const p = await f.command("import", {
    sources: [{ path: "paper.pdf", kind: "paper" }],
  });
  const artifact = await f.service.readArtifact(p.id, p.sources[0].artifact);
  assert.equal(artifact.mime, "application/pdf");
  assert.equal(artifact.encoding, "base64");
  assert.deepEqual(Buffer.from(artifact.content, "base64"), pdf);
  assert.ok(
    ["failed", "unavailable", "completed", "empty"].includes(
      p.sources[0].extraction.status,
    ),
  );
  assert.equal(p.stages.length, 0);
  assert.equal(p.ideas.length, 0);
});

test("historical artifact citations survive replacement and cannot read unrelated blobs", async (t) => {
  const f = await fixture(t);
  const first = await f.command("record", {
    path: "notes/history.md",
    content: "first version",
  });
  const saved = first.files.find((f) => f.path === "notes/history.md");
  await f.command("record", {
    path: "notes/history.md",
    content: "second version",
  });
  assert.equal(
    (await f.service.readArtifact(f.project.id, "notes/history.md")).content,
    "second version",
  );
  assert.equal(
    (
      await f.service.readArtifact(f.project.id, "notes/history.md", {
        hash: saved.sha256,
        revision: first.revision,
      })
    ).content,
    "first version",
  );
  await assert.rejects(
    f.service.readArtifact(f.project.id, "notes/other.md", {
      hash: saved.sha256,
    }),
    { code: "ARTIFACT_NOT_FOUND" },
  );
});

test("critic format retry reuses executed receipts instead of rerunning code", async (t) => {
  let implementationCalls = 0,
    critiques = 0;
  const f = await scientificFixture(
    t,
    async (ctx) => {
      if (ctx.stage === "baseline") {
        if (ctx.phase === "implement") implementationCalls++;
        else {
          critiques++;
          if (critiques === 1) return { verdict: "malformed" };
        }
        return trial(ctx, "Good", 0.5);
      }
      return trial(ctx, "Bad", 0.4);
    },
    { maxLimitationRounds: 1, maxExperimentRounds: 1 },
  );
  await f.command("start");
  const p = await waitFor(
    f.service,
    f.project.id,
    (p) => p.status === "exhausted",
  );
  assert.equal(implementationCalls, 1);
  assert.equal(critiques, 2);
  assert.equal(p.experiments.filter((e) => e.stage === "baseline").length, 1);
  assert.equal(p.runs[0].counters.experimentRounds, 1);
});

test("restart at pending critique resumes from saved execution without duplicate launch", async (t) => {
  let entered;
  const entering = new Promise((r) => (entered = r));
  let release;
  const f = await scientificFixture(
    t,
    async (ctx) => {
      if (ctx.stage === "baseline" && ctx.phase === "critique") {
        entered();
        return new Promise((r) => {
          release = () => r(trial(ctx, "Good", 0.5));
          ctx.signal.addEventListener("abort", release, { once: true });
        });
      }
      return trial(ctx, "Good", 0.5);
    },
    { maxLimitationRounds: 1, maxExperimentRounds: 1 },
  );
  await f.command("start");
  await entering;
  await f.service.dispose();
  let implementations = 0;
  const reopened = await createResearchService({
    root: path.join(f.dir, "state"),
    dispatch: async (ctx) => {
      if (ctx.stage === "baseline" && ctx.phase === "implement")
        implementations++;
      if (ctx.stage === "baseline")
        return {
          verdict: "Good",
          rationale: "Saved baseline receipt reviewed",
          experimentIds: ctx.executionReceipts.map((e) => e.id),
          evidence: ["sources/paper.txt"],
        };
      return new Promise((resolve) => {
        ctx.signal.addEventListener("abort", () => resolve({}), { once: true });
      });
    },
  });
  t.after(() => reopened.dispose());
  const before = await reopened.load(f.project.id);
  assert.equal(before.status, "paused");
  await reopened.command(before.id, {
    action: "resume",
    expectedRevision: before.revision,
    idempotencyKey: "restart-resume",
    sessionId: "session-bound",
  });
  await waitFor(reopened, before.id, (p) => p.stage === "subset");
  const after = await reopened.load(before.id);
  assert.equal(
    after.experiments.filter((e) => e.stage === "baseline").length,
    1,
  );
  assert.equal(implementations, 0);
  await reopened.dispose();
});

test("valid PDF import produces a text sibling for research source grounding", async (t) => {
  const f = await fixture(t);
  const stream = "BT /F1 12 Tf 72 720 Td (A small sample limitation.) Tj ET";
  const bodies = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
  ];
  let pdf = "%PDF-1.4\n";
  const offsets = [0];
  for (let i = 0; i < bodies.length; i++) {
    offsets.push(Buffer.byteLength(pdf));
    pdf += `${i + 1} 0 obj\n${bodies[i]}\nendobj\n`;
  }
  const xref = Buffer.byteLength(pdf);
  pdf += `xref\n0 6\n0000000000 65535 f \n${offsets
    .slice(1)
    .map((n) => String(n).padStart(10, "0") + " 00000 n ")
    .join(
      "\n",
    )}\ntrailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  await fs.writeFile(path.join(f.cwd, "valid.pdf"), pdf);
  const p = await f.command("import", { sources: [{ path: "valid.pdf" }] });
  assert.equal(p.sources[0].extraction.status, "completed");
  assert.match(
    (await f.service.readArtifact(p.id, p.sources[0].extraction.artifact))
      .content,
    /small sample limitation/,
  );
});

test("explicit error recovery resumes saved critic and retains reproduced baseline and scientific counters", async (t) => {
  let corrected = false;
  const f = await scientificFixture(
    t,
    async (ctx) => {
      if (ctx.stage === "baseline") return trial(ctx, "Good", 0.5);
      if (ctx.stage === "subset") {
        if (ctx.phase === "critique" && !corrected)
          return { verdict: "invalid", rationale: "broken format" };
        return trial(ctx, "Good", 0.75);
      }
      if (ctx.stage === "full") return trial(ctx, "Bad", 0.4);
      throw Error(ctx.stage);
    },
    { maxLimitationRounds: 1, maxExperimentRounds: 1 },
  );
  await f.command("start");
  const failed = await waitFor(
    f.service,
    f.project.id,
    (p) => p.status === "execution_error",
  );
  const baseline = failed.experiments.find((e) => e.stage === "baseline").id;
  assert.equal(failed.stage, "subset");
  const runId = failed.activeRunId;
  await f.command("record", {
    path: "notes/correction.md",
    content: "Corrected critic schema; reuse saved receipts.",
  });
  corrected = true;
  await f.command("resume", { feedback: "Use the valid decision schema" });
  const resumed = await waitFor(
    f.service,
    f.project.id,
    (p) => p.status === "exhausted",
  );
  assert.equal(resumed.activeRunId, runId);
  assert.equal(
    resumed.experiments.filter((e) => e.stage === "baseline").length,
    1,
  );
  assert.ok(resumed.experiments.some((e) => e.id === baseline));
  assert.equal(resumed.runs[0].counters.experimentRounds, 1);
  assert.equal(resumed.runs[0].resumeRequests.length, 1);
});

// Round 1 review regressions: public domain boundaries, not caller/UI guards.
test("reserved artifact aliases cannot damage journals and registered citations use canonical paths", async (t) => {
  const f = await fixture(t);
  for (const alias of [
    "./events.jsonl",
    ".//research.json",
    "./experiments//fake/receipt.json",
    "./exports//fake/manifest.json",
    ".//.artifacts/fake",
  ]) {
    await assert.rejects(
      f.command("record", { path: alias, content: "must not write" }),
      { code: "INVALID_INPUT" },
    );
    assert.equal((await f.service.load(f.project.id)).revision, 0);
  }
  await f.command("record", {
    path: "./notes//canonical.md",
    content: "canonical evidence",
  });
  const p = await f.service.load(f.project.id);
  assert.equal(p.files[0].path, "notes/canonical.md");
  assert.equal(
    (await f.service.readArtifact(p.id, ".//notes/canonical.md")).content,
    "canonical evidence",
  );
  await f.command("export");
});

test("cross-project bind and create share one session-ownership transaction", async (t) => {
  const f = await fixture(t);
  const a = await f.service.create({ title: "A", question: "a", cwd: f.cwd });
  const b = await f.service.create({ title: "B", question: "b", cwd: f.cwd });
  const results = await Promise.allSettled(
    [a, b].map((p) =>
      f.service.command(p.id, {
        action: "bind",
        sessionId: "racing-session",
        expectedRevision: p.revision,
        idempotencyKey: crypto.randomUUID(),
      }),
    ),
  );
  assert.equal(results.filter((r) => r.status === "fulfilled").length, 1);
  assert.equal(
    results.find((r) => r.status === "rejected").reason.code,
    "OWNERSHIP",
  );
  const c = await f.service.create({ title: "C", question: "c", cwd: f.cwd });
  const mixed = await Promise.allSettled([
    f.service.create({
      title: "new-owner",
      question: "new",
      cwd: f.cwd,
      sessionId: "create-bind-session",
    }),
    f.service.command(c.id, {
      action: "bind",
      sessionId: "create-bind-session",
      expectedRevision: c.revision,
      idempotencyKey: "create-bind",
    }),
  ]);
  assert.equal(mixed.filter((r) => r.status === "fulfilled").length, 1);
  assert.equal(
    mixed.find((r) => r.status === "rejected").reason.code,
    "OWNERSHIP",
  );
  assert.equal(
    (await f.service.list()).filter(
      (p) => p.sessionId === "create-bind-session",
    ).length,
    1,
  );
});

test("pause checkpoints a matrix before admitting its next cell and resume retains completed receipts", async (t) => {
  let implementations = 0;
  const f = await scientificFixture(
    t,
    async (ctx) => {
      if (ctx.stage === "baseline") {
        if (ctx.phase === "implement") {
          implementations++;
          return {
            experiments: [
              {
                ...toyExperiment(0.5),
                argv: [
                  process.execPath,
                  "-e",
                  `setTimeout(()=>console.log('{"accuracy":0.5}'),300)`,
                ],
              },
              toyExperiment(0.5),
            ],
            evidence: ["sources/paper.txt"],
          };
        }
        return trial(ctx, "Good", 0.5);
      }
      return trial(ctx, "Bad", 0.4);
    },
    { maxLimitationRounds: 1, maxExperimentRounds: 1 },
  );
  await f.command("start");
  await waitFor(f.service, f.project.id, (p) => Boolean(p.pendingExperiment));
  await f.command("pause");
  const paused = await waitFor(
    f.service,
    f.project.id,
    (p) => p.status === "paused",
  );
  assert.equal(
    paused.experiments.filter((e) => e.stage === "baseline").length,
    1,
  );
  assert.equal(paused.runs[0].pendingMatrix.nextIndex, 1);
  assert.equal(paused.stages.filter((s) => s.stage === "baseline").length, 0);
  const first = paused.experiments[0].id;
  await new Promise((r) => setTimeout(r, 20));
  await f.command("resume");
  const done = await waitFor(
    f.service,
    f.project.id,
    (p) => p.status === "exhausted",
  );
  assert.equal(implementations, 1);
  assert.equal(
    done.experiments.filter((e) => e.stage === "baseline").length,
    2,
  );
  assert.equal(done.experiments.filter((e) => e.id === first).length, 1);
});

test("post-selection receipts and ablations bind to the chosen idea, method revision and complete selected grid", async () => {
  const { applyPacket } = await import("../src/controller.js");
  const { hash } = await import("../src/store.js");
  const protocol = {
    dataset: "suite",
    split: "test",
    metrics: [{ name: "accuracy", direction: "maximize", tolerance: 0 }],
    benchmarks: [
      {
        id: "a",
        dataset: "A",
        split: "test-A",
        scopes: ["subset", "full"],
        seeds: [1],
      },
      { id: "b", dataset: "B", split: "test-B", scopes: ["full"], seeds: [1] },
    ],
  };
  const inputs = {
    code: [{ path: "model", sha256: "code" }],
    evaluator: [{ path: "eval", sha256: "eval" }],
    data: [{ path: "data", sha256: "data" }],
  };
  const full = protocol.benchmarks.map((b) => ({
    id: `full-${b.id}`,
    projectId: "p",
    runId: "r",
    stage: "full",
    ideaId: "idea-A",
    methodRevision: 0,
    parentExperimentIds: [],
    benchmarkId: b.id,
    dataset: b.dataset,
    split: b.split,
    seed: 1,
    protocolHash: hash(protocol),
    status: "completed",
    exitCode: 0,
    cleanupVerified: true,
    inputsUnchanged: true,
    inputs,
    metrics: [{ name: "accuracy", direction: "maximize", value: 0.8 }],
  }));
  const ablations = full.map((e) => ({
    ...structuredClone(e),
    id: e.id.replace("full", "ablation"),
    stage: "ablation",
    parentExperimentIds: full.map((e) => e.id),
    metrics: [{ name: "accuracy", direction: "maximize", value: 0.6 }],
  }));
  const state = {
    id: "p",
    activeRunId: "r",
    stage: "ablation",
    status: "running",
    protocol,
    policy: { maxEngineeringRounds: 2, maxAblationRefinements: 1 },
    ideas: [],
    experiments: [...full, ...ablations],
    runs: [
      {
        id: "r",
        currentIdeaId: "idea-B",
        bestIdeaId: "idea-A",
        bestExperimentIds: full.map((e) => e.id),
        methodRevision: 0,
        engineering: 0,
        counters: { ablationRefinements: 0 },
      },
    ],
    files: [],
    stages: [],
    reviews: [],
    downstreamStale: { ablations: true },
  };
  const packet = {
    verdict: "Good",
    rationale: "Removal reduces heldout accuracy",
    components: [
      {
        name: "component",
        removed: true,
        experimentId: ablations[0].id,
        experimentIds: ablations.map((e) => e.id),
      },
    ],
    experimentIds: ablations.map((e) => e.id),
    evidence: [],
  };
  for (const mutation of [
    (p) => {
      p.experiments.at(-1).ideaId = "idea-B";
    },
    (p) => {
      p.experiments.at(-1).methodRevision = 1;
    },
    (p) => {
      p.experiments.at(-1).inputs.evaluator[0].sha256 = "changed";
    },
    (p) => {
      p.experiments.at(-1).parentExperimentIds = [];
    },
  ]) {
    const p = structuredClone(state);
    mutation(p);
    assert.throws(() => applyPacket(p, packet), { code: "INVALID_PACKET" });
  }
  assert.throws(
    () =>
      applyPacket(structuredClone(state), {
        ...packet,
        components: [
          { name: "partial", removed: true, experimentIds: [ablations[0].id] },
        ],
      }),
    { code: "INVALID_PACKET" },
  );
  const p = structuredClone(state);
  applyPacket(p, packet);
  assert.equal(p.stage, "draft");
  assert.equal(p.reviews[0].componentComparisons[0].comparisons.length, 2);
  assert.equal(p.downstreamStale.ablations, false);
  const declared = structuredClone(state);
  applyPacket(declared, {
    ...packet,
    experimentIds: [ablations[0].id],
    components: [
      {
        name: "declared-small-grid",
        removed: true,
        benchmarkIds: ["a"],
        experimentIds: [ablations[0].id],
      },
    ],
  });
  assert.equal(
    declared.reviews[0].componentComparisons[0].comparisons.length,
    1,
  );
});

test("automatic isolated audit executes typed reruns before reporting current integrity passes", async (t) => {
  let auditImplementations = 0,
    auditCritiques = 0;
  const f = await scientificFixture(
    t,
    async (ctx, fixtureData) => {
      const r = ctx.snapshot.runs.at(-1);
      if (["baseline", "subset", "full"].includes(ctx.stage)) {
        const score = ctx.stage === "baseline" ? 0.5 : 0.75;
        if (ctx.phase !== "critique")
          await fs.writeFile(
            path.join(fixtureData.cwd, "code.js"),
            `console.log(JSON.stringify({accuracy:${score}}))`,
          );
        const packet = trial(ctx, "Good", score);
        if (packet.experiments)
          packet.experiments[0].argv = [process.execPath, "code.js"];
        return packet;
      }
      if (ctx.stage === "selection")
        return {
          ideaId: ctx.snapshot.ideas.find((i) => i.status === "successful").id,
          metric: "accuracy",
          rubric: "Heldout accuracy",
          rationale: "Selected measured success",
          evidence: ["sources/paper.txt"],
        };
      if (ctx.stage === "ablation")
        return {
          verdict: "Good",
          rationale: "Component removal check",
          components: [
            { name: "component", removed: true, experimentId: "$new" },
          ],
          experiments: [toyExperiment(0.6)],
          experimentIds: ["$new"],
          evidence: ["sources/paper.txt"],
        };
      if (ctx.stage === "draft")
        return {
          artifacts: [
            { path: "manuscript/audited.md", content: conferenceManuscript },
          ],
          artifact: "manuscript/audited.md",
          bibliography: [],
          claims: [
            {
              text: "Toy accuracy 0.75",
              codePath: `experiments/${r.bestExperimentIds[0]}/inputs/code.js`,
              experimentIds: r.bestExperimentIds,
            },
          ],
          evidence: ["sources/paper.txt"],
        };
      if (ctx.stage === "review")
        return { score: 8, issues: [], evidence: ["manuscript/audited.md"] };
      if (ctx.stage === "meta_review")
        return {
          decision: "accept",
          rationale: "Bounded deterministic fixture accepted",
          evidence: ["manuscript/audited.md"],
        };
      if (ctx.stage === "audit") {
        if (ctx.phase !== "critique") {
          auditImplementations++;
          await fs.writeFile(
            path.join(fixtureData.cwd, "code.js"),
            "console.log(JSON.stringify({accuracy:0.01}))",
          );
          return {
            artifacts: [
              {
                path: "reviews/specification.md",
                content:
                  "Toy executable checks validate frozen declared inputs; fixture semantic review.",
              },
            ],
            experiments: [
              {
                ...toyExperiment(0.75),
                argv: [process.execPath, "code.js"],
                stage: "reproduction",
              },
              {
                ...toyExperiment(0.75),
                stage: "specification",
                argv: [
                  process.execPath,
                  "-e",
                  `console.log('{"accuracy":0.75,"specificationPass":true}')`,
                ],
              },
            ],
            evidence: ["manuscript/audited.md"],
          };
        }
        auditCritiques++;
        assert.deepEqual(
          ctx.executionReceipts.map((e) => e.stage),
          ["reproduction", "specification"],
        );
        return {
          reports: [
            {
              dimension: "reproduction",
              status: "pass",
              engine: "deterministic fixture",
              evidence: ["manuscript/audited.md"],
              checks: { rerunExperimentIds: ["$new:reproduction"] },
            },
            {
              dimension: "specification",
              status: "pass",
              engine: "deterministic fixture",
              evidence: ["reviews/specification.md"],
              checks: {
                enforcement: "isolated",
                specificationExperimentIds: ["$new:specification"],
                semanticReviewArtifact: "reviews/specification.md",
              },
            },
            {
              dimension: "references",
              status: "pass",
              engine: "empty bibliography check",
              evidence: ["manuscript/audited.md"],
              checks: { resolved: [] },
            },
            {
              dimension: "method",
              status: "pass",
              engine: "deterministic claim map",
              evidence: ["manuscript/audited.md"],
              checks: { claimMappings: ctx.snapshot.manuscript.claims },
            },
          ],
          evidence: ["manuscript/audited.md"],
        };
      }
      throw Error(ctx.stage);
    },
    {
      isolation: "bwrap",
      maxLimitationRounds: 1,
      maxExperimentRounds: 1,
      maxSuccessfulIdeas: 1,
    },
  );
  await f.command("start");
  const p = await waitFor(f.service, f.project.id, (p) =>
    ["completed_unverified", "execution_error"].includes(p.status),
  );
  assert.equal(
    p.status,
    "completed_unverified",
    JSON.stringify(p.runs[0].error),
  );
  assert.equal(auditImplementations, 1);
  assert.equal(auditCritiques, 1);
  assert.match(await fs.readFile(path.join(f.cwd, "code.js"), "utf8"), /0.01/);
  assert.equal(
    p.experiments.find((e) => e.stage === "reproduction").metrics[0].value,
    0.75,
  );
  assert.equal(p.audits.filter((a) => a.status === "pass").length, 4);
  assert.equal((await f.command("export")).integrity, "passed");
  await f.command("record", {
    path: "notes/changed-code.md",
    content: "Change code invalidates dependent verification.",
    changeKind: "code",
  });
  assert.equal((await f.command("export")).integrity, "unverified");
});

test("successful meta refinement starts a fresh bounded peer-review cycle for the changed method", async () => {
  const { applyPacket } = await import("../src/controller.js");
  const { hash } = await import("../src/store.js");
  const protocol = {
    dataset: "toy",
    split: "test",
    metrics: [{ name: "accuracy", direction: "maximize", tolerance: 0 }],
    benchmarks: [
      {
        id: "default",
        dataset: "toy",
        split: "test",
        scopes: ["subset", "full"],
        seeds: [1],
      },
    ],
  };
  const original = {
    id: "old",
    projectId: "p",
    runId: "r",
    stage: "full",
    ideaId: "A",
    methodRevision: 0,
    parentExperimentIds: [],
    benchmarkId: "default",
    dataset: "toy",
    split: "test",
    seed: 1,
    protocolHash: hash(protocol),
    status: "completed",
    exitCode: 0,
    cleanupVerified: true,
    inputsUnchanged: true,
    inputs: {
      code: [{ path: "model", sha256: "old-code" }],
      evaluator: [{ path: "eval", sha256: "eval" }],
      data: [{ path: "data", sha256: "data" }],
    },
    metrics: [{ name: "accuracy", direction: "maximize", value: 0.8 }],
  };
  const refined = {
    ...structuredClone(original),
    id: "refined",
    stage: "meta_refinement",
    methodRevision: 1,
    parentExperimentIds: ["old"],
    inputs: {
      ...structuredClone(original.inputs),
      code: [{ path: "model", sha256: "new-code" }],
    },
    metrics: [{ name: "accuracy", direction: "maximize", value: 0.9 }],
  };
  const p = {
    id: "p",
    activeRunId: "r",
    stage: "meta_refinement",
    status: "running",
    protocol,
    policy: {
      maxEngineeringRounds: 2,
      maxReviewRounds: 2,
      maxAblationRefinements: 1,
      reviewAcceptScore: 8,
    },
    ideas: [],
    experiments: [original, refined],
    runs: [
      {
        id: "r",
        bestIdeaId: "A",
        bestExperimentIds: ["old"],
        methodRevision: 0,
        methodReviewRounds: 2,
        engineering: 0,
        selectionMetric: "accuracy",
        counters: {
          reviewRounds: 2,
          ablationRefinements: 1,
          metaRefinements: 1,
        },
        refinementFailures: [],
      },
    ],
    files: [
      { path: "manuscript/revised.md", sha256: "draft" },
      { path: "methods/new.js", sha256: "new-code" },
    ],
    stages: [],
    reviews: [],
    audits: [],
  };
  applyPacket(p, {
    verdict: "Good",
    rationale: "Verified paired improvement",
    experimentIds: ["refined"],
    evidence: [],
  });
  assert.equal(p.stage, "ablation");
  assert.equal(p.runs[0].methodRevision, 1);
  assert.equal(p.runs[0].methodReviewRounds, 0);
  const removed = {
    ...structuredClone(refined),
    id: "ablation",
    stage: "ablation",
    parentExperimentIds: ["refined"],
    metrics: [{ name: "accuracy", direction: "maximize", value: 0.6 }],
  };
  p.experiments.push(removed);
  applyPacket(p, {
    verdict: "Good",
    rationale: "Re-ablated changed method",
    experimentIds: ["ablation"],
    components: [
      { name: "component", removed: true, experimentId: "ablation" },
    ],
    evidence: [],
  });
  assert.equal(p.stage, "draft");
  applyPacket(p, {
    artifact: "manuscript/revised.md",
    bibliography: [],
    claims: [
      {
        text: "Revised result",
        codePath: "methods/new.js",
        experimentIds: ["refined"],
      },
    ],
    evidence: [],
  });
  assert.equal(p.stage, "review");
  applyPacket(p, { score: 7, issues: [], evidence: [] });
  assert.equal(p.stage, "rebuttal");
  applyPacket(p, {
    artifact: "manuscript/revised.md",
    experimentIds: [],
    changes: [],
    evidence: [],
  });
  assert.equal(p.stage, "review");
  applyPacket(p, { score: 7, issues: [], evidence: [] });
  assert.equal(p.stage, "meta_review");
  assert.equal(p.runs[0].counters.reviewRounds, 4);
  assert.equal(p.runs[0].methodReviewRounds, 2);
});

test("authorized failed-cell correction preserves successful matrix work and replaces failed evidence only", async (t) => {
  for (const kind of ["failed", "timeout", "output-limit", "invalid-spec"]) {
    let implementations = 0,
      corrections = 0,
      baselineCritiques = 0,
      criticIds = [];
    const f = await scientificFixture(
      t,
      async (ctx) => {
        if (ctx.stage === "baseline") {
          if (ctx.phase === "correct") {
            assertObjectJsonSchema(ctx.packetSchema);
            corrections++;
            assert.deepEqual(
              ctx.correctionContext.failedCells.map((c) => c.index),
              [1],
            );
            assert.equal(ctx.correctionContext.successfulCells.length, 1);
            assert.equal(
              ctx.correctionContext.feedback,
              "Correct the failed second cell",
            );
            return {
              experiments: [toyExperiment(0.5)],
              evidence: ["sources/paper.txt"],
            };
          }
          if (ctx.phase === "implement") {
            implementations++;
            const second =
              kind === "invalid-spec"
                ? { ...toyExperiment(0.5), argv: "invalid argv" }
                : kind === "timeout"
                  ? {
                      ...toyExperiment(0.5),
                      argv: [
                        process.execPath,
                        "-e",
                        "setInterval(()=>{},1000)",
                      ],
                      timeoutMs: 30,
                    }
                  : kind === "output-limit"
                    ? {
                        ...toyExperiment(0.5),
                        argv: [
                          process.execPath,
                          "-e",
                          "process.stdout.write('x'.repeat(1024));setInterval(()=>{},1000)",
                        ],
                      }
                    : {
                        ...toyExperiment(0.5),
                        argv: [process.execPath, "-e", "process.exit(1)"],
                      };
            return {
              experiments: [toyExperiment(0.5), second],
              evidence: ["sources/paper.txt"],
            };
          }
          baselineCritiques++;
          criticIds = ctx.executionReceipts.map((e) => e.id);
          assert.ok(
            ctx.executionReceipts.every((e) => e.status === "completed"),
          );
          return trial(ctx, "Good", 0.5);
        }
        return trial(ctx, "Bad", 0.4);
      },
      {
        maxLimitationRounds: 1,
        maxExperimentRounds: 1,
        maxExecutionRetries: 1,
        maxOutputBytes: 256,
        executionMode: "manual",
      },
    );
    await f.command("start");
    const failed = await waitFor(
      f.service,
      f.project.id,
      (p) => p.status === "execution_error",
    );
    const runId = failed.activeRunId;
    const first = failed.experiments.find(
      (e) => e.stage === "baseline" && e.status === "completed",
    );
    assert.ok(first, kind);
    const priorRevision = failed.revision;
    await assert.rejects(f.command("resume"), {
      code: "RETRY_FAILED_REQUIRED",
    });
    const withheld = await f.service.load(f.project.id);
    assert.equal(withheld.revision, priorRevision);
    assert.equal(withheld.runs[0].pendingMatrix.failedCell.index, 1);
    assert.equal(withheld.runs[0].pendingMatrix.nextIndex, 1);
    assert.equal(baselineCritiques, 0);
    assert.equal(failed.runs[0].counters.experimentRounds, 0);
    await f.command("resume", {
      retryFailed: true,
      feedback: "Correct the failed second cell",
      resumeContext: { reason: kind },
    });
    const done = await waitFor(f.service, f.project.id, (p) =>
      ["exhausted", "execution_error"].includes(p.status),
    );
    assert.equal(done.status, "exhausted", JSON.stringify(done.runs[0].error));
    assert.equal(done.activeRunId, runId);
    assert.equal(implementations, 1);
    assert.equal(corrections, 1);
    assert.equal(baselineCritiques, 1);
    assert.equal(done.experiments.filter((e) => e.id === first.id).length, 1);
    assert.equal(
      done.experiments.find((e) => e.id === first.id).receiptHash,
      first.receiptHash,
    );
    assert.equal(
      done.experiments.filter(
        (e) => e.stage === "baseline" && e.status === "completed",
      ).length,
      2,
    );
    assert.equal(criticIds.length, 2);
    assert.ok(criticIds.includes(first.id));
    const bad = done.experiments.filter(
      (e) => e.stage === "baseline" && e.status !== "completed",
    );
    assert.equal(bad.length, kind === "invalid-spec" ? 0 : 1);
    assert.ok(bad.every((e) => !criticIds.includes(e.id)));
    assert.equal(done.runs[0].counters.experimentRounds, 1);
    assert.equal(
      done.runs[0].matrixHistory.find((m) => m.stage === "baseline")
        .failureHistory.length,
      1,
    );
    assert.equal(done.runs[0].resumeRequests.at(-1).retryFailed, true);
  }
});

test("autonomous matrix correction is bounded and retains successful receipts", async (t) => {
  for (const shouldRecover of [true, false]) {
    let corrections = 0;
    const f = await scientificFixture(
      t,
      async (ctx) => {
        if (ctx.stage === "baseline" && ctx.phase === "implement")
          return {
            experiments: [
              toyExperiment(0.5),
              {
                ...toyExperiment(0.5),
                argv: [process.execPath, "-e", "process.exit(1)"],
              },
            ],
            evidence: [],
          };
        if (ctx.stage === "baseline" && ctx.phase === "correct") {
          corrections++;
          assert.equal(ctx.correctionContext.failedCells[0].index, 1);
          assert.equal(ctx.correctionContext.successfulCells.length, 1);
          return {
            experiments: [
              shouldRecover
                ? toyExperiment(0.5)
                : {
                    ...toyExperiment(0.5),
                    argv: [process.execPath, "-e", "process.exit(1)"],
                  },
            ],
          };
        }
        return trial(ctx, ctx.stage === "baseline" ? "Good" : "Bad", 0.5);
      },
      { maxLimitationRounds: 1, maxExperimentRounds: 1, maxCellCorrections: 2 },
    );
    assert.equal(f.project.policy.executionMode, "autonomous");
    await f.command("start");
    const result = await waitFor(f.service, f.project.id, (p) =>
      ["exhausted", "execution_error"].includes(p.status),
    );
    assert.equal(
      result.status,
      shouldRecover ? "exhausted" : "execution_error",
    );
    assert.equal(corrections, shouldRecover ? 1 : 2);
    const matrix = shouldRecover
      ? result.runs[0].matrixHistory.find((m) => m.stage === "baseline")
      : result.runs[0].pendingMatrix;
    assert.equal(matrix.failureHistory.length, shouldRecover ? 1 : 3);
    assert.equal(
      result.experiments.filter(
        (e) => e.stage === "baseline" && e.status === "completed",
      ).length,
      shouldRecover ? 2 : 1,
    );
    assert.equal(matrix.correctionAttempts[1], corrections);
    assert.equal(result.runs[0].resumeRequests?.length ?? 0, 0);
    await f.service.dispose();
    const reopened = await createResearchService({
      root: path.join(f.dir, "state"),
      dispatch: async () => ({}),
    });
    t.after(() => reopened.dispose());
    const saved = await reopened.load(f.project.id);
    assert.equal(saved.policy.executionMode, "autonomous");
    const savedMatrix = shouldRecover
      ? saved.runs[0].matrixHistory.find((m) => m.stage === "baseline")
      : saved.runs[0].pendingMatrix;
    assert.equal(savedMatrix.correctionAttempts[1], corrections);
    assert.equal(
      savedMatrix.failureHistory.length,
      matrix.failureHistory.length,
    );
    await reopened.dispose();
  }
});

test("start accepts a validated autonomy policy for a new run without changing prior run policy", async (t) => {
  const f = await scientificFixture(
    t,
    async () => {
      throw Error("fixture failure");
    },
    { executionMode: "manual", maxExecutionRetries: 0 },
  );
  await f.command("start");
  const first = await waitFor(
    f.service,
    f.project.id,
    (p) => p.status === "execution_error",
  );
  assert.equal(first.runs[0].policy.executionMode, "manual");
  await assert.rejects(f.command("start", { executionMode: "unbounded" }), {
    code: "INVALID_INPUT",
  });
  await f.command("start", {
    executionMode: "autonomous",
    maxCellCorrections: 1,
  });
  const second = await waitFor(
    f.service,
    f.project.id,
    (p) => p.status === "execution_error" && p.runs.length === 2,
  );
  assert.equal(second.runs[0].policy.executionMode, "manual");
  assert.equal(second.runs[1].policy.executionMode, "autonomous");
  assert.equal(second.runs[1].policy.maxCellCorrections, 1);
});

test("explicit cancel terminates a recoverable execution error without resuming scientific work", async (t) => {
  const f = await fixture(t, async () => {
    throw Error("Unavailable bounded fixture route");
  });
  await f.command("start");
  const failed = await waitFor(
    f.service,
    f.project.id,
    (p) => p.status === "execution_error",
  );
  const attempts = failed.runs.at(-1).attempts.length;
  const cancelled = await f.command("cancel");
  assert.equal(cancelled.status, "cancelled");
  assert.equal(cancelled.runs.at(-1).terminalReason, "cancelled");
  assert.equal(cancelled.runs.at(-1).attempts.length, attempts);
  assert.equal(cancelled.pendingExperiment, null);
});

test("invalid scientific packets retain the native child route and usage in failed attempt history", async (t) => {
  const model = {
    assigned: { provider: "fixture", model: "worker", reasoningEffort: "max" },
    observed: { provider: "fixture", model: "worker", reasoningEffort: "max" },
  };
  const usage = {
    inputTokens: 11,
    outputTokens: 3,
    totalTokens: 14,
    complete: true,
  };
  const f = await fixture(t, async () => ({
    model,
    usage,
    childId: "native-invalid-packet",
  }));
  await f.command("start");
  const p = await waitFor(
    f.service,
    f.project.id,
    (p) => p.status === "execution_error",
  );
  const attempt = p.runs.at(-1).attempts.at(-1);
  assert.deepEqual(attempt.model, model);
  assert.deepEqual(attempt.usage, usage);
  assert.equal(attempt.childId, "native-invalid-packet");
  assert.equal(attempt.status, "execution_error");
  assert.equal(p.experiments.length, 0);
});

test("native schema compatibility does not relax the host experiment matrix bound", async (t) => {
  const f = await fixture(t, async () => ({
    experiments: Array.from({ length: 1001 }, () => ({ argv: [], inputs: {} })),
  }));
  await f.command("start");
  const p = await waitFor(
    f.service,
    f.project.id,
    (p) => p.status === "execution_error",
  );
  assert.match(p.runs.at(-1).attempts.at(-1).error.message, /At most 1000/);
  assert.equal(p.experiments.length, 0);
});
