import fs from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
const execFileAsync = promisify(execFile);
const mimeFor = (file) =>
  ({
    ".pdf": "application/pdf",
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".webp": "image/webp",
    ".gif": "image/gif",
    ".json": "application/json",
    ".svg": "image/svg+xml",
    ".md": "text/markdown",
  })[path.extname(file).toLowerCase()] ?? "text/plain";
import {
  createStore,
  hash,
  clone,
  fail,
  text,
  identifier,
  safePath,
  canonicalPath,
} from "./store.js";
import {
  runExperiment,
  verifyReceipt,
  reconcileOwnedGroup,
} from "./experiments.js";
import {
  validatePolicy,
  activeRun,
  applyPacket,
  promptFor,
  invalidate,
  validateAudit,
  dependencies,
  AUDIT_DIMENSIONS,
  stagePacketSchema,
  STAGE_SCHEMAS,
  executionSubject,
  MAX_MATRIX_EXPERIMENTS,
} from "./controller.js";

const CRITIC_STAGES = new Set([
  "baseline",
  "subset",
  "full",
  "ablation",
  "ablation_refinement",
  "meta_refinement",
  "audit",
]);
const liveStatuses = ["running", "pausing", "waiting_for_checkpoint"];
const actions = [
  "bind",
  "start",
  "pause",
  "resume",
  "cancel",
  "record",
  "experiment",
  "audit",
  "export",
  "import",
  "source_import",
];
const stamp = () => new Date().toISOString();
function event(p, type, data = {}) {
  p.events.push({
    id: randomUUID(),
    type,
    at: stamp(),
    runId: p.activeRunId,
    ...data,
  });
}
function publicError(e) {
  return {
    code: e.code ?? "EXECUTION_ERROR",
    message: String(e.message ?? e).slice(0, 10000),
  };
}
function successfulCell(receipt) {
  return (
    receipt.status === "completed" &&
    receipt.exitCode === 0 &&
    receipt.cleanupVerified &&
    receipt.inputsUnchanged
  );
}
function correctionRequired(message) {
  return Object.assign(new Error(message), {
    code: "RETRY_FAILED_REQUIRED",
    requiresCorrection: true,
  });
}
export async function createResearchService({ root, dispatch, onChange } = {}) {
  text(root, "root");
  const store = await createStore(root);
  const drivers = new Map(),
    jobs = new Map();
  let disposed = false;
  const notify = (p) => {
    try {
      onChange?.(clone(p));
    } catch {
      /* A UI observer must not roll back durable work. */
    }
  };
  async function commit(p, type, data = {}) {
    p.revision++;
    event(p, type, data);
    const value = await store.save(p, { type, at: stamp(), ...data });
    notify(value);
    return value;
  }
  async function mutate(id, fn, type, data) {
    return store.exclusive(id, async () => {
      const p = await store.load(id);
      await fn(p);
      return commit(p, type, data);
    });
  }
  async function artifact(
    p,
    relative,
    content,
    kind = "evidence",
    internal = false,
  ) {
    relative = canonicalPath(relative);
    if (!Buffer.isBuffer(content))
      text(content, "artifact content", 20_000_000);
    if (Buffer.isBuffer(content) && content.length > 20_000_000)
      fail("INVALID_INPUT", "Artifact exceeds size limit");
    if (
      !internal &&
      /^(research\.json|events\.jsonl|\.research-lock|experiments|exports|\.artifacts)(\/|$)/.test(
        relative,
      )
    )
      fail("INVALID_INPUT", "Reserved state file");
    const dir = await store.projectRoot(p.id);
    const file = await safePath(dir, relative, { allowMissing: true });
    await fs.mkdir(path.dirname(file), { recursive: true });
    await safePath(dir, relative, { allowMissing: true });
    await fs.writeFile(file, content, { mode: 0o600 });
    const blobPath = `.artifacts/${hash(content)}`;
    const blob = await safePath(dir, blobPath, { allowMissing: true });
    await fs.mkdir(path.dirname(blob), { recursive: true });
    try {
      await fs.writeFile(blob, content, { flag: "wx", mode: 0o600 });
    } catch (error) {
      if (error.code !== "EEXIST") throw error;
      if (hash(await fs.readFile(blob)) !== hash(content))
        fail("ARTIFACT_TAMPERED", "Historical artifact blob hash mismatch");
    }
    const record = {
      path: relative,
      sha256: hash(content),
      bytes: Buffer.byteLength(content),
      kind,
      revision: p.revision + 1,
      runId: p.activeRunId,
      updatedAt: stamp(),
    };
    p.fileVersions ??= [];
    p.fileVersions.push({ ...record, blobPath });
    const index = p.files.findIndex((f) => f.path === relative);
    if (index < 0) p.files.push(record);
    else p.files[index] = record;
    return record;
  }
  async function validateFiles(p) {
    const dir = await store.projectRoot(p.id);
    for (const f of p.files) {
      const actual = hash(await fs.readFile(await safePath(dir, f.path)));
      if (actual !== f.sha256)
        fail(
          "ARTIFACT_TAMPERED",
          `Artifact changed outside revisioned service: ${f.path}`,
        );
    }
    for (const e of p.experiments)
      if (!(await verifyReceipt(e, { artifactRoot: dir })))
        fail("ARTIFACT_TAMPERED", `Experiment receipt changed: ${e.id}`);
  }
  async function ownSession(p, session) {
    if (session)
      for (const other of await store.list())
        if (other.id !== p.id && other.sessionId === session)
          fail(
            "OWNERSHIP",
            "Native session is already bound to another research project",
          );
  }
  // Recovery never repeats a stage launch or an interrupted experiment.
  try {
    for (const p of await store.list())
      if (
        liveStatuses.includes(p.status) ||
        p.status === "cancelling" ||
        p.pendingExperiment
      ) {
        const pending = p.pendingExperiment;
        const reconciliation = pending
          ? await reconcileOwnedGroup(pending)
          : { cleanupVerified: true, reason: "no_pending_process" };
        p.status = reconciliation.cleanupVerified
          ? "paused"
          : "cleanup_unverified";
        p.recovery = {
          reason: "interrupted_on_restart",
          at: stamp(),
          pendingExperiment: pending ?? null,
          reconciliation,
        };
        if (reconciliation.cleanupVerified) {
          p.pendingExperiment = null;
          if (pending && p.activeRunId && activeRun(p).pendingMatrix)
            activeRun(p).pendingMatrix.interruptedCell = {
              index: activeRun(p).pendingMatrix.nextIndex,
              job: pending,
              at: stamp(),
            };
        } else p.pendingExperiment = { ...pending, cleanup: reconciliation };
        if (p.activeRunId) {
          const r = activeRun(p);
          r.status = p.status;
          for (const a of r.attempts)
            if (a.status === "running") a.status = "interrupted";
        }
        await commit(p, "recovered_interrupted");
      }
  } catch (e) {
    await store.close();
    throw e;
  }
  async function execute(p, spec, signal, stage = p.stage, matrix = null) {
    const dir = await store.projectRoot(p.id);
    const timeoutMs = Math.min(
      spec.timeoutMs ?? p.policy.experimentTimeoutMs,
      p.policy.experimentTimeoutMs,
    );
    const benchmark = p.protocol?.benchmarks?.find(
      (b) => b.id === (spec.benchmarkId ?? "default"),
    );
    if (p.protocol && !benchmark)
      fail(
        "INVALID_INPUT",
        "Experiment benchmarkId must be declared in frozen protocol",
      );
    const subject = executionSubject(p, stage);
    const receipt = await runExperiment({
      cwd: spec.cwd ? await safePath(p.cwd, spec.cwd) : p.cwd,
      authorizedCwd: p.cwd,
      artifactRoot: dir,
      argv: spec.argv,
      inputs: spec.inputs ?? {},
      metrics: p.protocol?.metrics ?? [],
      benchmarkId: benchmark?.id ?? "default",
      dataset: benchmark?.dataset ?? null,
      split: benchmark?.split ?? null,
      seed: spec.seed ?? null,
      env: spec.env ?? {},
      protocolHash: p.protocol ? hash(p.protocol) : null,
      isolation: p.policy.isolation,
      stage,
      ...subject,
      runId: p.activeRunId,
      projectId: p.id,
      timeoutMs,
      maxOutputBytes: p.policy.maxOutputBytes,
      signal,
      admit: (launch) =>
        store.exclusive(p.id, async () => {
          const current = await store.load(p.id);
          if (current.status !== "running")
            fail(
              "PAUSE_CHECKPOINT",
              "Experiment admission withheld after pause/cancel",
            );
          if (current.pendingExperiment?.cleanup?.cleanupVerified === false)
            fail("CLEANUP_UNVERIFIED", "Unresolved prior compute lease");
          return launch();
        }),
      onSpawn: async (job) => {
        let startTicks = null;
        try {
          const stat = await fs.readFile(`/proc/${job.pid}/stat`, "utf8");
          startTicks = stat.slice(stat.lastIndexOf(")") + 2).split(" ")[19];
        } catch {}
        await mutate(
          p.id,
          (current) => {
            current.pendingExperiment = {
              ...job,
              startTicks,
              runId: p.activeRunId,
              stage,
            };
          },
          "experiment_started",
          { stage, attemptId: job.id },
        );
      },
    });
    await mutate(
      p.id,
      async (current) => {
        if (receipt.cleanupVerified) current.pendingExperiment = null;
        else {
          current.pendingExperiment = {
            ...current.pendingExperiment,
            cleanup: {
              cleanupVerified: false,
              reason: "process_group_cleanup_unverified",
            },
          };
          current.status = "cleanup_unverified";
          activeRun(current).status = "cleanup_unverified";
        }
        current.experiments.push(receipt);
        if (matrix) {
          const pending = activeRun(current).pendingMatrix;
          if (pending?.id !== matrix.id || pending.nextIndex !== matrix.index)
            fail(
              "INVALID_STATE",
              "Matrix receipt does not match its durable cell",
            );
          if (successfulCell(receipt)) {
            pending.successfulCells ??= {};
            pending.successfulCells[matrix.index] = receipt.id;
            pending.receiptIds = Object.entries(pending.successfulCells)
              .sort(([a], [b]) => Number(a) - Number(b))
              .map(([, id]) => id);
            pending.nextIndex = matrix.index + 1;
          } else {
            const failure = {
              index: matrix.index,
              status: receipt.status,
              receiptId: receipt.id,
              at: stamp(),
              error: {
                code: "EXPERIMENT_EXECUTION_ERROR",
                message: `Cell ${matrix.index} produced ${receipt.status}; explicit retryFailed correction is required`,
              },
            };
            pending.failedCell = failure;
            pending.failureHistory ??= [];
            pending.failureHistory.push(failure);
          }
        }

        for (const file of [
          ...Object.keys(receipt.artifactHashes),
          `experiments/${receipt.id}/receipt.json`,
        ]) {
          const contents = await fs.readFile(await safePath(dir, file));
          current.files.push({
            path: file,
            sha256: hash(contents),
            bytes: contents.length,
            kind: "experiment",
            runId: p.activeRunId,
            revision: current.revision + 1,
          });
        }
      },
      "experiment_finished",
      { attemptId: receipt.id, status: receipt.status },
    );
    return receipt;
  }
  function launch(id) {
    if (drivers.has(id) || disposed) return;
    const abort = new AbortController();
    const job = { abort, promise: null };
    drivers.set(id, job);
    job.promise = drive(id, abort.signal)
      .catch(async (error) => {
        if (disposed) return;
        await mutate(
          id,
          (p) => {
            if (!liveStatuses.includes(p.status)) return;
            p.status = "execution_error";
            const r = activeRun(p);
            r.status = p.status;
            r.terminalReason = "execution_error";
            r.error = publicError(error);
          },
          "driver_error",
        ).catch(() => {});
      })
      .finally(() => {
        if (drivers.get(id) === job) drivers.delete(id);
      });
  }
  async function checkpointMatrix(id, attemptId) {
    await mutate(
      id,
      (current) => {
        if (!["pausing", "waiting_for_checkpoint"].includes(current.status))
          return;
        current.status = "paused";
        const r = activeRun(current);
        r.status = "paused";
        const attempt = r.attempts.find((a) => a.id === attemptId);
        if (attempt) attempt.status = "checkpointed";
      },
      "matrix_checkpoint",
    );
  }
  async function dispatchStage(request) {
    let result;
    await store.exclusive(request.projectId, async () => {
      const current = await store.load(request.projectId);
      if (request.signal.aborted || disposed)
        fail("CANCELLED", "Stage cancelled before admission");
      if (current.status !== "running" || current.activeRunId !== request.runId)
        fail("PAUSE_CHECKPOINT", "Stage admission withheld after pause/cancel");
      // Invoke under the same project transaction as pause, but never hold it
      // while the admitted worker runs or cleans up.
      result = Promise.resolve(dispatch(request));
      result.catch(() => {});
    });
    const packet = await result;
    // The worker's route/usage is factual transport evidence even when later
    // scientific packet validation rejects its answer. Do not lose that trace.
    if (packet && (packet.model || packet.childId || packet.usage)) {
      await mutate(
        request.projectId,
        (current) => {
          if (current.activeRunId !== request.runId) return;
          const attempt = activeRun(current)
            .attempts.filter((a) => a.stage === request.stage)
            .at(-1);
          if (!attempt) return;
          const provenance = {
            phase: request.phase ?? "stage",
            role: request.role ?? null,
            status: "returned",
            at: stamp(),
            model: packet.model ?? { assigned: null, observed: null },
            childId: packet.childId ?? null,
            usage: packet.usage ?? null,
          };
          attempt.dispatches ??= [];
          attempt.dispatches.push(provenance);
          attempt.model = provenance.model;
          attempt.childId = provenance.childId;
          attempt.usage = provenance.usage;
        },
        "stage_dispatch_returned",
        { stage: request.stage, phase: request.phase ?? "stage" },
      );
    }
    return packet;
  }
  async function failMatrixCell(id, matrix, error) {
    await mutate(
      id,
      (current) => {
        const pending = activeRun(current).pendingMatrix;
        if (pending?.id !== matrix.id)
          fail("INVALID_STATE", "Failed cell does not match durable matrix");
        if (pending.failedCell?.index === matrix.nextIndex) return;
        const failure = {
          index: matrix.nextIndex,
          status: "invalid_spec",
          receiptId: null,
          at: stamp(),
          error: publicError(error),
        };
        pending.failedCell = failure;
        pending.failureHistory ??= [];
        pending.failureHistory.push(failure);
      },
      "matrix_cell_failed",
      {
        matrixId: matrix.id,
        index: matrix.nextIndex,
        error: publicError(error),
      },
    );
  }
  async function correctMatrix(p, matrix, signal) {
    const failure = matrix.failedCell;
    if (!failure) fail("INVALID_STATE", "Correction has no failed matrix cell");
    const context = {
      matrixId: matrix.id,
      failedCells: [
        { ...failure, experiment: clone(matrix.experiments[failure.index]) },
      ],
      successfulCells: Object.entries(matrix.successfulCells ?? {}).map(
        ([index, receiptId]) => ({ index: Number(index), receiptId }),
      ),
      feedback: matrix.retryAuthorization?.feedback ?? null,
      resumeContext: matrix.retryAuthorization?.resumeContext ?? null,
    };
    const packet = await dispatchStage({
      projectId: p.id,
      runId: p.activeRunId,
      stage: p.stage,
      phase: "correct",
      role: "implementer",
      signal,
      sessionId: p.sessionId,
      snapshot: clone(p),
      projectRoot: await store.projectRoot(p.id),
      correctionContext: context,
      prompt:
        promptFor(p) +
        "\nExplicit retryFailed authorization permits correction of failed cells only. Return experiments in exactly the same order as correctionContext.failedCells, one replacement for each failed cell. Do not reschedule successful cells. Successful receipts remain frozen. Correct execution argv/code with worker tools as needed. Correction context: " +
        JSON.stringify(context),
      requirements:
        "{experiments:[one replacement spec per correctionContext.failedCells entry],artifacts?:[{path,content,kind?,encoding?}]}",
      packetSchema: {
        type: "object",
        required: ["experiments"],
        properties: {
          experiments: {
            ...stagePacketSchema(p.stage).properties.experiments,
            description:
              "Exactly one replacement experiment; the host rejects any other count before execution.",
          },
          artifacts: stagePacketSchema(p.stage).properties.artifacts,
        },
        additionalProperties: true,
      },
    });
    if (signal.aborted || disposed) fail("CANCELLED", "Correction cancelled");
    if (
      !packet ||
      !Array.isArray(packet.experiments) ||
      packet.experiments.length !== 1 ||
      !packet.experiments[0] ||
      typeof packet.experiments[0] !== "object" ||
      Array.isArray(packet.experiments[0])
    )
      fail(
        "INVALID_CORRECTION",
        "Return exactly one replacement experiment for the failed cell",
      );
    if (
      packet.artifacts &&
      (!Array.isArray(packet.artifacts) || packet.artifacts.length > 1000)
    )
      fail("INVALID_CORRECTION", "Invalid correction artifacts");
    await mutate(
      p.id,
      async (current) => {
        const pending = activeRun(current).pendingMatrix;
        if (
          pending?.id !== matrix.id ||
          !pending.correctionPending ||
          pending.failedCell?.index !== failure.index
        )
          fail(
            "INVALID_STATE",
            "Correction authorization no longer matches failed cell",
          );
        for (const artifactSpec of packet.artifacts ?? [])
          await artifact(
            current,
            artifactSpec.path,
            artifactSpec.encoding === "base64"
              ? Buffer.from(artifactSpec.content, "base64")
              : artifactSpec.content,
            artifactSpec.kind,
          );
        const correction = {
          index: failure.index,
          failedReceiptId: failure.receiptId,
          previousSpec: clone(pending.experiments[failure.index]),
          replacementSpec: clone(packet.experiments[0]),
          at: stamp(),
          model: packet.model ?? null,
          childId: packet.childId ?? null,
          usage: packet.usage ?? null,
        };
        pending.experiments[failure.index] = packet.experiments[0];
        pending.corrections ??= [];
        pending.corrections.push(correction);
        pending.proposal = {
          ...pending.proposal,
          ...packet,
          experiments: pending.experiments,
        };
        delete pending.failedCell;
        delete pending.correctionPending;
      },
      "matrix_corrected",
      { matrixId: matrix.id, index: failure.index },
    );
    return activeRun(await store.load(p.id)).pendingMatrix;
  }
  async function drive(id, signal) {
    while (!signal.aborted && !disposed) {
      let p = await store.load(id);
      if (p.status !== "running") return;
      const stage = p.stage,
        runId = p.activeRunId,
        attemptId = randomUUID();
      await mutate(
        id,
        (current) => {
          activeRun(current).attempts.push({
            id: attemptId,
            stage,
            status: "running",
            startedAt: stamp(),
          });
        },
        "stage_started",
        { stage, attemptId },
      );
      p = await store.load(id);
      if (signal.aborted || disposed) return;
      let result, error;
      try {
        const pending = activeRun(p).pendingCritique;
        let matrix = activeRun(p).pendingMatrix;
        if (matrix?.correctionPending) {
          matrix = await correctMatrix(p, matrix, signal);
          p = await store.load(id);
        }
        if (matrix?.failedCell)
          throw correctionRequired(
            "A failed matrix cell requires resume {retryFailed:true} before correction",
          );
        result =
          pending?.stage === stage
            ? pending.proposal
            : matrix?.stage === stage
              ? matrix.proposal
              : await dispatchStage({
                  projectId: id,
                  runId,
                  stage,
                  prompt: promptFor(p),
                  requirements: STAGE_SCHEMAS[stage],
                  packetSchema: CRITIC_STAGES.has(stage)
                    ? {
                        type: "object",
                        properties: {
                          experiments:
                            stagePacketSchema(stage).properties.experiments,
                          artifacts:
                            stagePacketSchema(stage).properties.artifacts,
                        },
                        required: ["experiments"],
                        additionalProperties: true,
                      }
                    : stagePacketSchema(stage),
                  signal,
                  sessionId: p.sessionId,
                  snapshot: clone(p),
                  projectRoot: await store.projectRoot(id),
                  phase: CRITIC_STAGES.has(stage) ? "implement" : "stage",
                });
        if (signal.aborted) break;
        if (!result || typeof result !== "object")
          fail("INVALID_PACKET", "Stage packet must be an object");
        const newIds = [...(pending?.receiptIds ?? matrix?.receiptIds ?? [])];
        if (!pending && !matrix && result.artifacts) {
          if (
            !Array.isArray(result.artifacts) ||
            result.artifacts.length > 1000
          )
            fail("INVALID_PACKET", "Invalid artifacts");
          await mutate(
            id,
            async (current) => {
              for (const f of result.artifacts)
                await artifact(
                  current,
                  f.path,
                  f.encoding === "base64"
                    ? Buffer.from(f.content, "base64")
                    : f.content,
                  f.kind,
                );
            },
            "stage_artifacts",
            { stage },
          );
        }
        if (!pending && (matrix || result.experiments)) {
          if (!matrix) {
            if (
              !Array.isArray(result.experiments) ||
              result.experiments.length > MAX_MATRIX_EXPERIMENTS
            )
              fail(
                "INVALID_PACKET",
                `At most ${MAX_MATRIX_EXPERIMENTS} experiments per packet`,
              );
            await mutate(
              id,
              (current) => {
                activeRun(current).pendingMatrix = {
                  id: randomUUID(),
                  stage,
                  proposal: result,
                  experiments: result.experiments,
                  nextIndex: 0,
                  receiptIds: [],
                  successfulCells: {},
                  failureHistory: [],
                  corrections: [],
                  at: stamp(),
                };
              },
              "matrix_planned",
              { stage },
            );
          }
          while (true) {
            const current = await store.load(id);
            matrix = activeRun(current).pendingMatrix;
            if (signal.aborted || disposed) return;
            if (current.status !== "running") {
              if (
                ["pausing", "waiting_for_checkpoint"].includes(current.status)
              )
                await checkpointMatrix(id, attemptId);
              return;
            }
            if (matrix.nextIndex >= matrix.experiments.length) break;
            try {
              const spec = matrix.experiments[matrix.nextIndex];
              const executionStage =
                stage === "audit" ? (spec.stage ?? spec.kind) : stage;
              if (
                stage === "audit" &&
                !["reproduction", "specification"].includes(executionStage)
              )
                fail(
                  "INVALID_PACKET",
                  "Audit experiments require reproduction/specification stage",
                );
              if (
                stage !== "audit" &&
                ((spec.stage && spec.stage !== stage) ||
                  (spec.kind && spec.kind !== stage))
              )
                fail(
                  "INVALID_PACKET",
                  "Experiment stage cannot override its owning research stage",
                );
              if (
                stage === "audit" &&
                spec.stage &&
                spec.kind &&
                spec.stage !== spec.kind
              )
                fail("INVALID_PACKET", "Conflicting audit experiment roles");
              const receipt = await execute(
                current,
                spec,
                signal,
                executionStage,
                { id: matrix.id, index: matrix.nextIndex },
              );
              if (!successfulCell(receipt))
                throw correctionRequired(
                  `Cell ${matrix.nextIndex} failed (${receipt.status}); resume with retryFailed:true to correct it`,
                );
              newIds.push(receipt.id);
            } catch (error) {
              if (
                error.code === "PAUSE_CHECKPOINT" ||
                signal.aborted ||
                error.code === "CANCELLED"
              )
                throw error;
              await failMatrixCell(id, matrix, error);
              throw Object.assign(error, { requiresCorrection: true });
            }
          }
        }
        if (signal.aborted) break;
        const generated = (await store.load(id)).experiments.filter((e) =>
          newIds.includes(e.id),
        );
        function tokenIds(value) {
          if (value === "$new") return newIds;
          const match = /^\$new:(reproduction|specification)$/.exec(value);
          return match
            ? generated.filter((e) => e.stage === match[1]).map((e) => e.id)
            : null;
        }
        function resolveNew(value) {
          if (Array.isArray(value))
            return value.flatMap((item) => {
              const ids = typeof item === "string" ? tokenIds(item) : null;
              return ids ?? [resolveNew(item)];
            });
          if (value && typeof value === "object")
            return Object.fromEntries(
              Object.entries(value).map(([key, item]) => [
                key,
                resolveNew(item),
              ]),
            );
          if (typeof value === "string") {
            const ids = tokenIds(value);
            if (ids) {
              if (!ids.length)
                fail(
                  "INVALID_PACKET",
                  "Receipt token has no executed experiments",
                );
              return ids[0];
            }
          }
          return value;
        }
        result = resolveNew(result);
        if (CRITIC_STAGES.has(stage)) {
          if (!pending)
            await mutate(
              id,
              (current) => {
                activeRun(current).pendingCritique = {
                  stage,
                  proposal: result,
                  receiptIds: newIds,
                  at: stamp(),
                };
                const matrix = activeRun(current).pendingMatrix;
                if (matrix) {
                  activeRun(current).matrixHistory ??= [];
                  activeRun(current).matrixHistory.push({
                    id: matrix.id,
                    stage: matrix.stage,
                    receiptIds: [...matrix.receiptIds],
                    failureHistory: clone(matrix.failureHistory ?? []),
                    corrections: clone(matrix.corrections ?? []),
                    completedAt: stamp(),
                  });
                }
                delete activeRun(current).pendingMatrix;
              },
              "critique_pending",
              { stage },
            );
          const fresh = await store.load(id);
          if (signal.aborted || disposed) return;
          const executionReceipts = fresh.experiments.filter((e) =>
            (activeRun(fresh).pendingCritique?.receiptIds ?? []).includes(e.id),
          );
          const proposal = result;
          result = await dispatchStage({
            projectId: id,
            runId,
            stage,
            phase: "critique",
            role: "critic",
            prompt:
              promptFor(fresh) +
              "\nIndependently critique the actual saved experiment receipts. Do not execute new experiments or trust the implementation proposal verdict. Return only a decision packet. Actual receipts: " +
              JSON.stringify(executionReceipts),
            requirements: STAGE_SCHEMAS[stage],
            packetSchema: stagePacketSchema(stage),
            signal,
            sessionId: fresh.sessionId,
            snapshot: clone(fresh),
            projectRoot: await store.projectRoot(id),
            executionReceipts,
            implementationProposal: proposal,
          });
          if (signal.aborted) break;
          if (result?.experiments?.length)
            fail("INVALID_PACKET", "Critic cannot request execution");
          result = resolveNew(result);
        }
        // Validate source excerpt against saved content before the pure state transition.
        if (stage === "limitations")
          for (const l of result.limitations ?? []) {
            const dir = await store.projectRoot(id);
            if (
              !(
                await fs.readFile(await safePath(dir, l.source), "utf8")
              ).includes(l.excerpt)
            )
              fail(
                "INVALID_PACKET",
                "Limitation excerpt is absent from cited artifact",
              );
          }
        await mutate(
          id,
          async (current) => {
            if (
              current.activeRunId !== runId ||
              !liveStatuses.includes(current.status)
            )
              return;
            await validateFiles(current);
            const candidate = clone(current);
            applyPacket(candidate, result);
            const implementationProvenance =
              activeRun(candidate).pendingCritique?.proposal;
            delete activeRun(candidate).pendingCritique;
            delete activeRun(candidate).pendingMatrix;
            const a = activeRun(candidate).attempts.find(
              (a) => a.id === attemptId,
            );
            a.status = "completed";
            a.endedAt = stamp();
            a.implementationModel = implementationProvenance?.model ?? null;
            a.implementationChildId = implementationProvenance?.childId ?? null;
            a.usage = result.usage ?? null;
            a.implementationUsage = implementationProvenance?.usage ?? null;
            a.model = result.model ?? { assigned: null, observed: null };
            a.childId = result.childId ?? null;
            activeRun(candidate).executionRetries = 0;
            if (
              (["pausing", "waiting_for_checkpoint"].includes(current.status) &&
                candidate.status === "pausing") ||
              (["pausing", "waiting_for_checkpoint"].includes(current.status) &&
                candidate.status === "waiting_for_checkpoint")
            ) {
              candidate.status = "paused";
              activeRun(candidate).status = "paused";
            }
            Object.assign(current, candidate);
          },
          "stage_completed",
          { stage, attemptId },
        );
      } catch (e) {
        if (e.code === "PAUSE_CHECKPOINT") {
          await checkpointMatrix(id, attemptId);
          return;
        }
        error = e;
      }
      if (error) {
        if (signal.aborted) return;
        await mutate(
          id,
          (current) => {
            if (
              current.activeRunId !== runId ||
              !liveStatuses.includes(current.status)
            )
              return;
            const r = activeRun(current);
            const a = r.attempts.find((a) => a.id === attemptId);
            a.status = "execution_error";
            a.error = publicError(error);
            a.endedAt = stamp();
            r.executionRetries++;
            if (
              ["pausing", "waiting_for_checkpoint"].includes(current.status)
            ) {
              current.status = "paused";
              r.status = "paused";
            } else if (
              error.requiresCorrection ||
              r.executionRetries > current.policy.maxExecutionRetries
            ) {
              current.status = "execution_error";
              r.status = "execution_error";
              r.terminalReason = "execution_error";
              r.error = publicError(error);
            }
          },
          "stage_execution_error",
          { stage, attemptId, error: publicError(error) },
        );
      }
    }
  }
  const service = {
    async list() {
      return (await store.list()).map((p) => ({ ...p, idempotency: {} }));
    },
    async load(id) {
      return { ...(await store.load(id)), idempotency: {} };
    },
    async create(input) {
      if (disposed)
        fail("SERVICE_DISPOSED", "Research service has been disposed");
      if (!input || typeof input !== "object")
        fail("INVALID_INPUT", "Project input required");
      const {
        title,
        question,
        cwd,
        sessionId = null,
        idempotencyKey = null,
      } = input;
      text(title, "title", 500);
      text(question, "question", 100000);
      text(cwd, "cwd", 10000);
      if (sessionId !== null) text(sessionId, "sessionId", 200);
      const policy = validatePolicy(input.policy);
      const authorizedCwd = await fs.realpath(cwd);
      if (!(await fs.stat(authorizedCwd)).isDirectory())
        fail("INVALID_INPUT", "cwd must be a directory");
      return store.exclusive("_ownership", () =>
        store.exclusive("_creation", async () => {
          const digest = hash({
            title,
            question,
            cwd: authorizedCwd,
            sessionId,
            policy,
          });
          if (idempotencyKey) {
            text(idempotencyKey, "idempotencyKey", 200);
            const existing = (await store.list()).find(
              (p) => p.creationKey === idempotencyKey,
            );
            if (existing) {
              if (existing.creationHash !== digest)
                fail(
                  "IDEMPOTENCY_CONFLICT",
                  "Creation key used with different input",
                );
              return existing;
            }
          }
          await ownSession({ id: null }, sessionId);
          const p = {
            schemaVersion: 1,
            id: randomUUID(),
            title,
            question,
            cwd: authorizedCwd,
            sessionId,
            revision: 0,
            status: "ready",
            stage: "protocol",
            stages: [],
            limitations: [],
            ideas: [],
            experiments: [],
            reviews: [],
            audits: [],
            events: [],
            policy,
            runs: [],
            activeRunId: null,
            files: [],
            sources: [],
            exports: [],
            integrity: "unverified",
            idempotency: {},
            createdAt: stamp(),
            creationKey: idempotencyKey,
            creationHash: digest,
          };
          const created = await store.create(p);
          notify(created);
          return created;
        }),
      );
    },
    async command(id, c) {
      identifier(id);
      if (!c || typeof c !== "object")
        fail("INVALID_INPUT", "Command required");
      text(c.idempotencyKey, "idempotencyKey", 200);
      if (!Number.isInteger(c.expectedRevision) || c.expectedRevision < 0)
        fail("INVALID_INPUT", "expectedRevision is required");
      let launchAfter = false,
        cancelAfter = false,
        manual = null;
      const transaction = (fn) =>
        c.action === "bind"
          ? store.exclusive("_ownership", () => store.exclusive(id, fn))
          : store.exclusive(id, fn);
      const value = await transaction(async () => {
        const p = await store.load(id);
        if (c.projectId && c.projectId !== id)
          fail("OWNERSHIP", "Command project does not match selected project");
        const owner =
          c.ownerSessionId ??
          c.currentSessionId ??
          (c.action === "bind" ? null : c.sessionId);
        if (owner && p.sessionId && owner !== p.sessionId)
          fail("OWNERSHIP", "Command belongs to a different native session");
        const digest = hash(c);
        const old = p.idempotency[c.idempotencyKey];
        if (old) {
          if (old.hash !== digest)
            fail(
              "IDEMPOTENCY_CONFLICT",
              "Key already used for a different command",
            );
          return old.result;
        }
        if (c.expectedRevision !== p.revision)
          fail(
            "REVISION_CONFLICT",
            `Expected revision ${c.expectedRevision}; current ${p.revision}`,
          );
        if (!actions.includes(c.action))
          fail("INVALID_ACTION", `Unknown research command ${c.action}`);
        if (
          (p.status === "cleanup_unverified" ||
            p.pendingExperiment?.cleanup?.cleanupVerified === false) &&
          ["start", "resume", "experiment", "bind"].includes(c.action)
        )
          fail(
            "CLEANUP_UNVERIFIED",
            "A previous compute job has unresolved ownership; new execution is withheld",
          );
        switch (c.action) {
          case "bind": {
            text(c.sessionId, "sessionId", 200);
            if (
              liveStatuses.includes(p.status) ||
              (p.status === "paused" && p.activeRunId)
            )
              fail(
                "BUSY",
                "An active or paused run cannot change its owning session",
              );
            await ownSession(p, c.sessionId);
            p.sessionId = c.sessionId;
            break;
          }
          case "start": {
            if (!dispatch)
              fail(
                "DISPATCH_UNAVAILABLE",
                "Conductor research dispatcher is unavailable",
              );
            if (!p.sessionId)
              fail("SESSION_REQUIRED", "Bind a native Research session first");
            if (
              liveStatuses.includes(p.status) ||
              p.status === "paused" ||
              jobs.has(id)
            )
              fail("BUSY", "Project already owns work");
            await validateFiles(p);
            p.activeRunId = randomUUID();
            p.stage = "protocol";
            p.status = "running";
            p.integrity = "unverified";
            p.runs.push({
              id: p.activeRunId,
              sessionId: p.sessionId,
              status: "running",
              stage: "protocol",
              startedAt: stamp(),
              profile: p.policy.profile,
              policy: clone(p.policy),
              counters: {
                limitationRounds: 0,
                experimentRounds: 0,
                ablationRefinements: 0,
                reviewRounds: 0,
                metaRefinements: 0,
              },
              engineering: 0,
              executionRetries: 0,
              attempts: [],
              queue: [],
              baselineExperimentIds: [],
              bestExperimentIds: [],
              methodRevision: 0,
              methodReviewRounds: 0,
              refinementFailures: [],
            });
            launchAfter = true;
            break;
          }
          case "pause": {
            if (p.status !== "running")
              fail("INVALID_STATE", "Only running research can pause");
            p.status = "pausing";
            activeRun(p).status = "pausing";
            p.pauseRequestedAt = stamp();
            const timer = setTimeout(() => {
              mutate(
                id,
                (current) => {
                  if (current.status === "pausing")
                    current.status = "waiting_for_checkpoint";
                },
                "pause_checkpoint_deadline",
              ).catch(() => {});
            }, p.policy.pauseCheckpointDeadlineMs);
            timer.unref?.();
            break;
          }
          case "resume": {
            if (!dispatch)
              fail(
                "DISPATCH_UNAVAILABLE",
                "Conductor research dispatcher is unavailable",
              );
            if (
              !["paused", "execution_error", "blocked"].includes(p.status) ||
              !p.activeRunId
            )
              fail(
                "INVALID_STATE",
                "Only paused or recoverable failed research can resume",
              );
            if (drivers.has(id) || jobs.has(id))
              fail("BUSY", "Previous work has not released ownership");
            const matrix = activeRun(p).pendingMatrix;
            if (matrix?.failedCell) {
              if (c.retryFailed !== true)
                throw correctionRequired(
                  `Matrix cell ${matrix.failedCell.index} failed; resume with retryFailed:true and correction feedback to replace only this cell`,
                );
              matrix.correctionPending = true;
              matrix.retryAuthorization = {
                at: stamp(),
                feedback: c.feedback ?? null,
                resumeContext: c.resumeContext ?? null,
              };
              const critique = activeRun(p).pendingCritique;
              if (critique?.receiptIds?.includes(matrix.failedCell.receiptId))
                delete activeRun(p).pendingCritique;
            }
            if (activeRun(p).pendingMatrix?.interruptedCell) {
              if (c.retryInterrupted !== true)
                fail(
                  "INTERRUPTED_EXPERIMENT",
                  "An interrupted matrix cell requires explicit retryInterrupted authorization",
                );
              delete activeRun(p).pendingMatrix.interruptedCell;
            }
            p.status = "running";
            activeRun(p).status = "running";
            activeRun(p).executionRetries = 0;
            activeRun(p).resumeRequests ??= [];
            activeRun(p).resumeRequests.push({
              at: stamp(),
              feedback: c.feedback ?? null,
              retryFailed: c.retryFailed === true,
              context: c.resumeContext ?? null,
            });
            launchAfter = true;
            break;
          }
          case "cancel": {
            if (
              ![
                ...liveStatuses,
                "paused",
                "execution_error",
                "blocked",
              ].includes(p.status)
            )
              fail("INVALID_STATE", "No active work to cancel");
            p.status = "cancelling";
            cancelAfter = true;
            break;
          }
          case "record": {
            if (liveStatuses.includes(p.status) || p.status === "cancelling")
              fail("BUSY", "Pause research before editing evidence");
            await artifact(p, c.path, c.content, c.kind);
            invalidate(
              p,
              c.changeKind ??
                (c.path.startsWith("manuscript/") ? "manuscript" : "code"),
            );
            break;
          }
          case "import":
          case "source_import": {
            if (liveStatuses.includes(p.status))
              fail("BUSY", "Pause research before importing evidence");
            if (
              !Array.isArray(c.sources) ||
              !c.sources.length ||
              c.sources.length > 1000
            )
              fail("INVALID_INPUT", "Source list required");
            for (const source of c.sources) {
              const file = await safePath(p.cwd, source.path);
              if (!(await fs.stat(file)).isFile())
                fail("INVALID_INPUT", "Import source must be a file");
              const contents = await fs.readFile(file);
              if (contents.length > 20_000_000)
                fail("INVALID_INPUT", "Source exceeds import limit");
              const artifactPath = `sources/${randomUUID()}-${path.basename(file)}`;
              await artifact(p, artifactPath, contents, "source");
              let extraction = { status: "not_required" };
              if (path.extname(file).toLowerCase() === ".pdf") {
                try {
                  const { stdout } = await execFileAsync(
                    "pdftotext",
                    ["-layout", file, "-"],
                    {
                      timeout: 15000,
                      maxBuffer: 20_000_000,
                      killSignal: "SIGKILL",
                      encoding: "utf8",
                    },
                  );
                  if (stdout.trim()) {
                    const extractedPath = artifactPath + ".txt";
                    await artifact(p, extractedPath, stdout, "source-text");
                    extraction = {
                      status: "completed",
                      artifact: extractedPath,
                      engine: "pdftotext",
                      at: stamp(),
                    };
                  } else
                    extraction = {
                      status: "empty",
                      reason: "No extractable text; scanned paper may need OCR",
                    };
                } catch (error) {
                  extraction = {
                    status: error.code === "ENOENT" ? "unavailable" : "failed",
                    error: publicError(error),
                    engine: "pdftotext",
                  };
                }
              }
              p.sources.push({
                extraction,
                id: randomUUID(),
                artifact: artifactPath,
                sourcePath: source.path,
                title: source.title ?? path.basename(file),
                kind: source.kind ?? "source",
                origin: "imported",
                sha256: hash(contents),
                importedAt: stamp(),
                prerequisites: "unverified",
              });
            }
            invalidate(p, "code");
            break;
          }
          case "experiment": {
            if (!p.activeRunId)
              fail("INVALID_STATE", "Experiment requires an existing run");
            if (jobs.has(id) || drivers.has(id) || p.pendingExperiment)
              fail("BUSY", "Project already owns an active execution");
            if (
              ![
                "paused",
                "execution_error",
                "completed_unverified",
                "blocked",
                "exhausted",
              ].includes(p.status)
            )
              fail(
                "INVALID_STATE",
                "Pause research before a manual experiment",
              );
            const spec = c.experiment ?? c;
            manual = { spec, stage: c.stage ?? p.stage };
            p.status = "running";
            break;
          }
          case "audit": {
            await validateFiles(p);
            validateAudit(p, c.report ?? c);
            break;
          }
          case "export": {
            await validateFiles(p);
            const deps = dependencies(p);
            for (const a of p.audits)
              if (a.status === "pass" && hash(a.dependencies) !== hash(deps)) {
                a.previousStatus = a.status;
                a.status = "stale";
              }
            const reports = AUDIT_DIMENSIONS.map((d) =>
              p.audits.filter((a) => a.dimension === d).at(-1),
            );
            p.integrity = reports.every(
              (a) =>
                a?.status === "pass" && hash(a.dependencies) === hash(deps),
            )
              ? "passed"
              : "unverified";
            const exportId = randomUUID();
            const exportPath = `exports/${exportId}/manifest.json`;
            const files = [];
            const dir = await store.projectRoot(p.id);
            for (const f of p.files.filter(
              (f) => !f.path.startsWith("exports/"),
            )) {
              const copyPath = `exports/${exportId}/files/${f.path}`;
              const bytes = await fs.readFile(await safePath(dir, f.path));
              await artifact(p, copyPath, bytes, "export", true);
              files.push({
                path: f.path,
                bundlePath: copyPath,
                sha256: f.sha256,
                bytes: bytes.length,
              });
            }
            const manifest = {
              schemaVersion: 1,
              projectId: id,
              revision: p.revision,
              runId: p.activeRunId,
              createdAt: stamp(),
              profile: p.policy.profile,
              policy: p.policy,
              counters: p.activeRunId ? activeRun(p).counters : null,
              integrity: p.integrity,
              dependencies: deps,
              files,
              snapshot: { ...clone(p), idempotency: {} },
            };
            await artifact(
              p,
              exportPath,
              JSON.stringify(manifest, null, 2),
              "export",
              true,
            );
            p.exports.push({
              id: exportId,
              path: exportPath,
              sha256: hash(JSON.stringify(manifest, null, 2)),
              revision: p.revision + 1,
              integrity: p.integrity,
            });
            break;
          }
        }
        p.revision++;
        event(p, `command_${c.action}`);
        const response = clone(p);
        response.idempotency = {};
        p.idempotency[c.idempotencyKey] = { hash: digest, result: response };
        await store.save(p, { type: `command_${c.action}`, at: stamp() });
        notify(p);
        return response;
      });
      if (launchAfter) launch(id);
      if (cancelAfter) {
        drivers.get(id)?.abort.abort();
        jobs.get(id)?.abort.abort();
        await Promise.allSettled(
          [drivers.get(id)?.promise, jobs.get(id)?.promise].filter(Boolean),
        );
        return mutate(
          id,
          (p) => {
            if (p.pendingExperiment?.cleanup?.cleanupVerified === false) {
              p.status = "cleanup_unverified";
              if (p.activeRunId) activeRun(p).status = "cleanup_unverified";
              return;
            }
            p.status = "cancelled";
            p.pendingExperiment = null;
            if (p.activeRunId) {
              const r = activeRun(p);
              r.status = "cancelled";
              r.terminalReason = "cancelled";
              r.endedAt = stamp();
              for (const a of r.attempts)
                if (a.status === "running") a.status = "cancelled";
            }
          },
          "cancelled",
        );
      }
      if (manual) {
        const abort = new AbortController();
        const job = { abort, promise: null };
        jobs.set(id, job);
        job.promise = (async () => {
          try {
            await execute(
              await store.load(id),
              manual.spec,
              abort.signal,
              manual.stage,
            );
          } catch (error) {
            await mutate(
              id,
              (p) => {
                p.lastExecutionError = publicError(error);
              },
              "manual_execution_error",
            );
          } finally {
            await mutate(
              id,
              (p) => {
                if ([...liveStatuses].includes(p.status)) p.status = "paused";
              },
              "manual_execution_settled",
            );
            jobs.delete(id);
          }
        })();
      }
      return value;
    },
    async readArtifact(id, relative, options = {}) {
      relative = canonicalPath(relative);
      const p = await store.load(id);
      const historical =
        options.hash !== undefined || options.revision !== undefined;
      const record = historical
        ? ((p.fileVersions ?? [])
            .filter(
              (f) =>
                f.path === relative &&
                (!options.hash || f.sha256 === options.hash) &&
                (options.revision === undefined ||
                  f.revision <= options.revision),
            )
            .at(-1) ??
          p.files.find(
            (f) =>
              f.path === relative &&
              options.hash === f.sha256 &&
              (options.revision === undefined ||
                f.revision <= options.revision),
          ))
        : p.files.find((f) => f.path === relative);
      const dir = await store.projectRoot(id);
      const file = await safePath(
        dir,
        historical && record?.blobPath ? record.blobPath : relative,
        { allowMissing: true },
      );
      if (!record) fail("ARTIFACT_NOT_FOUND", "Artifact is not registered");
      const bytes = await fs.readFile(file);
      if (hash(bytes) !== record.sha256)
        fail(
          "ARTIFACT_TAMPERED",
          "Artifact changed outside revisioned service",
        );
      const encoding =
        options.encoding === "base64" ||
        /^(application\/pdf|image\/(png|jpeg|webp|gif))$/.test(
          mimeFor(relative),
        )
          ? "base64"
          : "utf8";
      return {
        path: relative,
        content: bytes.toString(encoding),
        encoding,
        hash: record.sha256,
        revision: record.revision,
        mime: mimeFor(relative),
      };
    },
    async dispose() {
      if (disposed) return;
      disposed = true;
      for (const job of [...drivers.values(), ...jobs.values()])
        job.abort.abort();
      await Promise.allSettled(
        [...drivers.values(), ...jobs.values()].map((j) => j.promise),
      );
      for (const p of await store.list())
        if (liveStatuses.includes(p.status)) {
          p.status = "paused";
          if (p.activeRunId) activeRun(p).status = "paused";
          await commit(p, "service_paused");
        }
      await store.close();
    },
  };
  return service;
}
