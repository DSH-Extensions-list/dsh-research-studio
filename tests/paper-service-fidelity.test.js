import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import * as serviceModule from "../src/service.js";
import { hash } from "../src/store.js";

const manuscript =
  "# Title: A grounded method\n\n## Abstract\nA concise summary of the paper.\n\n## Introduction\nThe scientific motivation and problem.\n\n## Method\nThe proposed method and its mechanism.\n\n## Experiments\nThe evaluation setup and dataset.\n\n## Results\nThe observed experimental findings.\n\n## Conclusion\nThe limits and main conclusions.\n\n## References\nReference A.\n";

test("autonomous manuscript validation rejects missing and empty sections", () => {
  assert.equal(typeof serviceModule.validateConferenceManuscript, "function");
  serviceModule.validateConferenceManuscript(manuscript);
  assert.throws(
    () =>
      serviceModule.validateConferenceManuscript(
        manuscript.replace(
          "## Results\nThe observed experimental findings.\n",
          "## Results\n",
        ),
      ),
    { code: "INVALID_MANUSCRIPT" },
  );
  assert.throws(
    () =>
      serviceModule.validateConferenceManuscript(
        manuscript.replace("## Abstract", "## Summary"),
      ),
    { code: "INVALID_MANUSCRIPT" },
  );
});

test("selected code snapshot derives bytes from frozen receipt, and detects tampering", async (t) => {
  assert.equal(typeof serviceModule.selectedCodeSnapshot, "function");
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "selected-code-test-"));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  await fs.mkdir(path.join(root, "experiments/r1/inputs/src"), {
    recursive: true,
  });
  await fs.writeFile(
    path.join(root, "experiments/r1/inputs/src/model.js"),
    "selected code",
  );
  const receipt = {
    id: "r1",
    inputs: { code: [{ path: "src/model.js", sha256: hash("selected code") }] },
    artifactHashes: {
      "experiments/r1/inputs/src/model.js": hash("selected code"),
    },
  };
  const files = await serviceModule.selectedCodeSnapshot(root, [receipt]);
  assert.equal(files[0].path, "src/model.js");
  assert.equal(files[0].content.toString(), "selected code");
  await fs.writeFile(
    path.join(root, "experiments/r1/inputs/src/model.js"),
    "tampered",
  );
  await assert.rejects(serviceModule.selectedCodeSnapshot(root, [receipt]), {
    code: "ARTIFACT_TAMPERED",
  });
});

test("autonomous limitations and seeds use independent saved-source critiques", async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "paper-critic-test-"));
  const cwd = path.join(root, "cwd");
  await fs.mkdir(cwd);
  const phases = [],
    acceptedByGenerator = [],
    critiqued = [];
  let secondFailures = 0;
  const references = ["A", "B"].map((title, i) => ({
    title,
    url: `https://example.org/${i}`,
    retrievedAt: "2026-01-01",
    artifact: "sources/paper.txt",
  }));
  const s = await serviceModule.createResearchService({
    root: path.join(root, "state"),
    dispatch: async (ctx) => {
      phases.push(`${ctx.stage}:${ctx.phase}`);
      if (ctx.stage === "protocol")
        return {
          protocol: {
            dataset: "toy",
            split: "test",
            metrics: [
              { name: "accuracy", direction: "maximize", tolerance: 0 },
            ],
          },
          evidence: [],
        };
      if (ctx.stage === "limitations" && ctx.phase === "stage")
        return {
          limitations: [
            {
              id: "l",
              text: "weakness",
              source: "sources/paper.txt",
              excerpt: "weakness",
              verified: true,
            },
          ],
          expand: false,
          evidence: ["sources/paper.txt"],
        };
      if (ctx.stage === "limitations" && ctx.phase === "critique")
        return {
          limitations: [{ id: "l", verified: true }],
          expand: false,
          evidence: ["sources/paper.txt"],
        };
      if (ctx.stage === "seeds" && ctx.phase === "stage") {
        acceptedByGenerator.push(
          (ctx.snapshot.runs.at(-1).pendingSeedPool?.accepted ?? []).map(
            (i) => i.id,
          ),
        );
        return {
          ideas: [0, 1].map((i) => ({
            id: `i${i}`,
            hypothesis: `Idea ${i}`,
            mechanism: "change",
            novelty: { score: 10, rationale: "self score", references },
          })),
          evidence: [],
        };
      }
      if (ctx.stage === "seeds" && ctx.phase === "critique") {
        const id = ctx.implementationProposal.ideas[0].id;
        critiqued.push(id);
        if (id === "i1" && secondFailures++ === 0)
          throw Error("transient critic failure");
        return {
          ideas: [0, 1].map((i) => ({
            id: `i${i}`,
            novelty: {
              score: i + 1,
              rationale: "independent score",
              references,
            },
          })),
          evidence: ["sources/paper.txt"],
        };
      }
      throw Error("stop after seeds");
    },
  });
  t.after(async () => {
    await s.dispose();
    await fs.rm(root, { recursive: true, force: true });
  });
  let p = await s.create({
    title: "test",
    question: "question",
    cwd,
    sessionId: "s",
    policy: { seedPoolSize: 2, maxExecutionRetries: 1 },
  });
  async function command(action, fields = {}) {
    p = await s.load(p.id);
    p = await s.command(p.id, {
      action,
      expectedRevision: p.revision,
      idempotencyKey: crypto.randomUUID(),
      ...fields,
    });
  }
  await command("record", {
    path: "sources/paper.txt",
    content: "weakness A B",
  });
  await command("start");
  for (let i = 0; i < 500; i++) {
    p = await s.load(p.id);
    if (p.status === "execution_error") break;
    await new Promise((r) => setTimeout(r, 10));
  }
  assert.ok(phases.includes("limitations:critique"));
  assert.ok(phases.includes("seeds:critique"));
  assert.equal(p.ideas[0].id, "i1");
  assert.equal(p.ideas[0].novelty.score, 2);
  assert.deepEqual(acceptedByGenerator.slice(0, 2), [[], ["i0"]]);
  assert.deepEqual(critiqued, ["i0", "i1", "i1"]);
  assert.deepEqual(
    p.runs[0].seedReviews.map((x) => x.ideaId),
    ["i0", "i1"],
  );
});

test("reproduction executes original frozen inputs after user cwd changes", async (t) => {
  assert.equal(typeof serviceModule.prepareReproductionWorkspace, "function");
  const { runExperiment } = await import("../src/experiments.js");
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "reproduction-"));
  const cwd = path.join(root, "cwd"),
    project = path.join(root, "project");
  await fs.mkdir(cwd);
  await fs.mkdir(project);
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  await fs.writeFile(
    path.join(cwd, "model.js"),
    "console.log(JSON.stringify({accuracy:0.75}))",
  );
  await fs.writeFile(path.join(cwd, "eval.js"), "// evaluator");
  await fs.writeFile(path.join(cwd, "data.json"), "[1]");
  const argv = [process.execPath, "model.js"];
  const inputs = {
    code: ["model.js"],
    evaluator: ["eval.js"],
    data: ["data.json"],
  };
  const original = await runExperiment({
    cwd,
    artifactRoot: project,
    argv,
    inputs,
    metrics: [{ name: "accuracy", direction: "maximize" }],
  });
  await fs.writeFile(
    path.join(cwd, "model.js"),
    "console.log(JSON.stringify({accuracy:0.1}))",
  );
  const prepared = await serviceModule.prepareReproductionWorkspace(
    project,
    original,
  );
  const rerun = await runExperiment({
    cwd: prepared.cwd,
    authorizedCwd: prepared.cwd,
    artifactRoot: project,
    argv: original.argv,
    env: original.environment,
    inputs: prepared.inputs,
    metrics: [{ name: "accuracy", direction: "maximize" }],
  });
  assert.equal(rerun.metrics[0].value, 0.75);
  assert.deepEqual(rerun.inputs, original.inputs);
  assert.match(await fs.readFile(path.join(cwd, "model.js"), "utf8"), /0\.1/);
});

test("saved partial seed pool survives service restart without repeating accepted review", async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "seed-restart-"));
  const cwd = path.join(root, "cwd"),
    state = path.join(root, "state");
  await fs.mkdir(cwd);
  const reviews = [],
    references = ["A", "B"].map((title, i) => ({
      title,
      url: `https://example.org/${i}`,
      retrievedAt: "2026-01-01",
      artifact: "source.txt",
    }));
  let rejectSecond = true;
  const dispatch = async (ctx) => {
    if (ctx.stage === "protocol")
      return {
        protocol: {
          dataset: "toy",
          split: "test",
          metrics: [{ name: "accuracy", direction: "maximize", tolerance: 0 }],
        },
        evidence: [],
      };
    if (ctx.stage === "limitations" && ctx.phase === "stage")
      return {
        limitations: [
          {
            id: "l",
            text: "weakness",
            source: "source.txt",
            excerpt: "weakness",
            verified: true,
          },
        ],
        expand: false,
        evidence: ["source.txt"],
      };
    if (ctx.stage === "limitations")
      return {
        limitations: [{ id: "l", verified: true }],
        expand: false,
        evidence: ["source.txt"],
      };
    if (ctx.stage === "seeds" && ctx.phase === "stage")
      return {
        ideas: [0, 1].map((i) => ({
          id: `i${i}`,
          hypothesis: `Idea ${i}`,
          mechanism: "change",
          novelty: { score: 10, rationale: "proposal", references },
        })),
        evidence: ["source.txt"],
      };
    if (ctx.stage === "seeds") {
      const id = ctx.implementationProposal.ideas[0].id;
      reviews.push(id);
      if (id === "i1" && rejectSecond) throw Error("temporary outage");
      return {
        ideas: [{ id, novelty: { score: 5, rationale: "review", references } }],
        evidence: ["source.txt"],
      };
    }
    throw Error("stop after seeds");
  };
  let service = await serviceModule.createResearchService({
    root: state,
    dispatch,
  });
  t.after(async () => {
    await service.dispose();
    await fs.rm(root, { recursive: true, force: true });
  });
  let p = await service.create({
    title: "test",
    question: "question",
    cwd,
    sessionId: "s",
    policy: { seedPoolSize: 2, maxExecutionRetries: 0 },
  });
  const command = async (action) => {
    p = await service.load(p.id);
    p = await service.command(p.id, {
      action,
      expectedRevision: p.revision,
      idempotencyKey: crypto.randomUUID(),
    });
  };
  p = await service.command(p.id, {
    action: "record",
    path: "source.txt",
    content: "weakness A B",
    expectedRevision: p.revision,
    idempotencyKey: crypto.randomUUID(),
  });
  await command("start");
  for (let i = 0; i < 500; i++) {
    p = await service.load(p.id);
    if (p.status === "execution_error") break;
    await new Promise((r) => setTimeout(r, 10));
  }
  assert.deepEqual(
    p.runs[0].pendingSeedPool.accepted.map((i) => i.id),
    ["i0"],
  );
  await service.dispose();
  rejectSecond = false;
  service = await serviceModule.createResearchService({
    root: state,
    dispatch,
  });
  await command("resume");
  for (let i = 0; i < 500; i++) {
    p = await service.load(p.id);
    if (p.status === "execution_error") break;
    await new Promise((r) => setTimeout(r, 10));
  }
  assert.equal(p.ideas.length, 2);
  assert.deepEqual(reviews, ["i0", "i1", "i1"]);
  assert.deepEqual(
    p.runs[0].seedReviews.map((r) => r.ideaId),
    ["i0", "i1"],
  );
});
