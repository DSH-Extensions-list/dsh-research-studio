import test from "node:test";
import assert from "node:assert/strict";
import { applyPacket, DEFAULT_POLICY } from "../src/controller.js";
import { hash } from "../src/store.js";

function project(stage = "subset") {
  const protocol = {
    dataset: "data",
    split: "test",
    metrics: [
      { name: "accuracy", direction: "maximize", tolerance: 0.01 },
      { name: "loss", direction: "minimize", tolerance: 0.02 },
    ],
  };
  const p = {
    id: "p",
    activeRunId: "r",
    stage,
    status: "running",
    protocol,
    policy: { ...DEFAULT_POLICY },
    files: [
      { path: "draft.md", sha256: "draft" },
      { path: "revised.md", sha256: "revised" },
      { path: "code.py", sha256: "code" },
    ],
    reviews: [],
    stages: [],
    experiments: [],
    ideas: [{ id: "idea", runId: "r", status: "unused", history: [] }],
    runs: [
      {
        id: "r",
        currentIdeaId: "idea",
        bestIdeaId: "idea",
        bestExperimentIds: ["best"],
        baselineExperimentIds: ["base"],
        selectionMetric: "accuracy",
        methodRevision: 0,
        engineering: 0,
        counters: { ablationRefinements: 0, reviewRounds: 0 },
        pendingIssues: [],
        refinementFailures: [],
        queue: [],
      },
    ],
    manuscript: {
      artifact: "draft.md",
      bibliography: [],
      claims: [{ text: "claim", codePath: "code.py", experimentIds: ["best"] }],
    },
  };
  function receipt(id, stage, accuracy, loss) {
    return {
      id,
      stage,
      projectId: "p",
      runId: "r",
      ideaId: "idea",
      methodRevision: 0,
      parentExperimentIds: stage === "ablation" ? ["best"] : [],
      benchmarkId: "default",
      dataset: "data",
      split: "test",
      seed: null,
      status: "completed",
      exitCode: 0,
      cleanupVerified: true,
      inputsUnchanged: true,
      protocolHash: hash(protocol),
      inputs: {
        code: [{ sha256: "code" }],
        evaluator: [{ sha256: "eval" }],
        data: [{ sha256: "data" }],
      },
      metrics: [
        { name: "accuracy", direction: "maximize", value: accuracy },
        { name: "loss", direction: "minimize", value: loss },
      ],
    };
  }
  p.experiments.push(
    receipt("base", "baseline", 0.8, 0.2),
    receipt("best", "full", 0.85, 0.15),
    receipt("candidate", "subset", 0.82, 0.24),
    receipt("abl", "ablation", 0.82, 0.17),
  );
  return p;
}
const decision = {
  verdict: "Good",
  ideaId: "idea",
  rationale: "assessed",
  experimentIds: ["candidate"],
  evidence: [],
};

test("Good rejects material regressions despite another improved metric", () => {
  assert.throws(
    () => applyPacket(project(), structuredClone(decision)),
    /regression/i,
  );
});
test("Good permits a within-tolerance regression and requires a real improvement", () => {
  const p = project();
  p.experiments.find((e) => e.id === "candidate").metrics[1].value = 0.215;
  applyPacket(p, structuredClone(decision));
  assert.equal(p.stage, "full");
  const tied = project();
  tied.experiments.find((e) => e.id === "candidate").metrics[0].value = 0.8;
  tied.experiments.find((e) => e.id === "candidate").metrics[1].value = 0.2;
  assert.throws(
    () => applyPacket(tied, structuredClone(decision)),
    /improvement/i,
  );
});
test("revised rebuttal requires updated bibliography and claim mappings", () => {
  const p = project("rebuttal");
  assert.throws(
    () =>
      applyPacket(p, {
        artifact: "revised.md",
        experimentIds: [],
        changes: [],
        evidence: [],
      }),
    /bibliography|claims/i,
  );
});
test("rebuttal saves and validates metadata for the revised manuscript", () => {
  const p = project("rebuttal");
  const claims = [
    { text: "new claim", codePath: "code.py", experimentIds: ["best"] },
  ];
  applyPacket(p, {
    artifact: "revised.md",
    experimentIds: [],
    changes: [],
    bibliography: [],
    claims,
    evidence: [],
  });
  assert.equal(p.manuscript.claims[0].text, "new claim");
});
test("bad ablation requests refinement and exhaustion records reason", () => {
  const p = project("ablation");
  const packet = {
    verdict: "Bad",
    rationale: "component is harmful",
    experimentIds: ["abl"],
    components: [{ name: "x", removed: true, experimentId: "abl" }],
    evidence: [],
  };
  applyPacket(p, structuredClone(packet));
  assert.equal(p.stage, "ablation_refinement");
  const exhausted = project("ablation");
  exhausted.policy.maxAblationRefinements = 0;
  applyPacket(exhausted, structuredClone(packet));
  assert.equal(exhausted.stage, "draft");
  assert.match(exhausted.runs[0].ablationDecision.reason, /exhaust/i);
});
test("unchanged rebuttal may retain previously verified metadata", () => {
  const p = project("rebuttal");
  p.manuscript.artifactHash = "draft";
  applyPacket(p, {
    artifact: "draft.md",
    experimentIds: [],
    changes: [],
    evidence: [],
  });
  assert.equal(p.manuscript.claims[0].text, "claim");
});
test("overwriting the same manuscript path requires fresh metadata", () => {
  const p = project("rebuttal");
  p.manuscript.artifactHash = "older";
  assert.throws(
    () =>
      applyPacket(p, {
        artifact: "draft.md",
        experimentIds: [],
        changes: [],
        evidence: [],
      }),
    /bibliography|claims/i,
  );
});
test("rebuttal rejects claims detached from executed code", () => {
  const p = project("rebuttal");
  assert.throws(
    () =>
      applyPacket(p, {
        artifact: "revised.md",
        experimentIds: [],
        changes: [],
        bibliography: [],
        claims: [
          { text: "claim", codePath: "code.py", experimentIds: ["missing"] },
        ],
        evidence: [],
      }),
    /code|evidence/i,
  );
});
test("ablation engineering exhaustion cannot silently approve the method", () => {
  const p = project("ablation");
  p.runs[0].engineering = p.policy.maxEngineeringRounds;
  p.policy.maxAblationRefinements = 0;
  applyPacket(p, {
    verdict: "Engineer",
    rationale: "unclean breakdown",
    experimentIds: ["abl"],
    components: [{ name: "x", removed: true, experimentId: "abl" }],
    evidence: [],
  });
  assert.equal(p.runs[0].ablationDecision.decision, "exhausted");
});
test("failed ablation refinement preserves prior best and records failed refinement", () => {
  const p = project("ablation_refinement");
  const old = p.experiments.find((e) => e.id === "best");
  p.experiments.push({
    ...structuredClone(old),
    id: "refined",
    stage: "ablation_refinement",
    methodRevision: 1,
    parentExperimentIds: ["best"],
  });
  p.runs[0].ablationDecision = { decision: "refine", reason: "unclean" };
  applyPacket(p, {
    verdict: "Bad",
    rationale: "did not improve",
    experimentIds: ["refined"],
    evidence: [],
  });
  assert.deepEqual(p.runs[0].bestExperimentIds, ["best"]);
  assert.equal(p.runs[0].ablationDecision.decision, "refinement_failed");
});

test("novelty requires two distinct referenced works, not duplicate entries", () => {
  const p = project("seeds");
  p.policy.seedPoolSize = 1;
  p.ideas = [];
  const ref = {
    title: "Related work",
    url: "https://example.org/work",
    retrievedAt: "2026-01-01",
    artifact: "draft.md",
  };
  const idea = {
    id: "seed",
    hypothesis: "A distinct hypothesis",
    mechanism: "A distinct mechanism",
    novelty: {
      score: 8,
      rationale: "Compared literature",
      references: [ref, { ...ref, url: ref.url + "#section" }],
    },
  };
  assert.throws(
    () => applyPacket(p, { ideas: [idea], evidence: [] }),
    /distinct/i,
  );
});
