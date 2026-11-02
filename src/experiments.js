import fs from "node:fs/promises";
import path from "node:path";
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { hash, fail, safePath, within, atomicJson } from "./store.js";

export async function hashInputs(cwd, inputs = {}) {
  const result = {};
  async function walk(relative) {
    const file = await safePath(cwd, relative);
    const st = await fs.stat(file);
    if (st.isDirectory()) {
      const children = await fs.readdir(file);
      let out = [];
      for (const name of children.sort())
        out.push(...(await walk(path.posix.join(relative, name))));
      return out;
    }
    if (!st.isFile())
      fail("INVALID_INPUT", "Only ordinary files may be experiment inputs");
    return [{ path: relative, sha256: hash(await fs.readFile(file)) }];
  }
  for (const [kind, paths] of Object.entries(inputs)) {
    if (
      !["code", "evaluator", "data"].includes(kind) ||
      !Array.isArray(paths) ||
      paths.length > 10000
    )
      fail("INVALID_INPUT", "Inputs must be code/evaluator/data path arrays");
    result[kind] = [];
    for (const relative of paths) result[kind].push(...(await walk(relative)));
  }
  return result;
}
function alive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return e.code === "EPERM";
  }
}
export async function processGroupMembers(group) {
  if (process.platform !== "linux") return [];
  const out = [];
  for (const name of await fs.readdir("/proc")) {
    if (!/^\d+$/.test(name)) continue;
    try {
      const stat = await fs.readFile(`/proc/${name}/stat`, "utf8");
      const fields = stat.slice(stat.lastIndexOf(")") + 2).split(" ");
      if (Number(fields[2]) === group && fields[0] !== "Z")
        out.push(Number(name));
    } catch {}
  }
  return out;
}
/** Missing leader identity never authorizes signalling a nonempty group. */
export async function reconcileOwnedGroup(job) {
  if (process.platform !== "linux")
    return { cleanupVerified: false, reason: "process_identity_unavailable" };
  const group = job.processGroup ?? job.pid;
  if (!Number.isInteger(group) || group <= 1)
    return { cleanupVerified: false, reason: "invalid_group_identity" };
  const members = await processGroupMembers(group);
  if (!members.length)
    return {
      cleanupVerified: true,
      reason: "recorded_group_empty",
      members: [],
    };
  let leaderMatches = false;
  try {
    const stat = await fs.readFile(`/proc/${job.pid}/stat`, "utf8");
    const fields = stat.slice(stat.lastIndexOf(")") + 2).split(" ");
    leaderMatches =
      Boolean(job.startTicks) &&
      fields[19] === job.startTicks &&
      Number(fields[2]) === group;
  } catch {}
  if (!leaderMatches)
    return {
      cleanupVerified: false,
      reason: "leader_identity_unavailable_with_live_group",
      members,
    };
  const cleanupVerified = await stopOwnedGroup(group);
  return {
    cleanupVerified,
    reason: cleanupVerified
      ? "owned_group_stopped"
      : "owned_group_cleanup_unverified",
    members: await processGroupMembers(group),
  };
}
export async function stopOwnedGroup(pid) {
  if (!Number.isInteger(pid) || pid <= 1) return false;
  try {
    process.kill(-pid, "SIGTERM");
  } catch (e) {
    if (e.code !== "ESRCH") throw e;
  }
  await new Promise((r) => setTimeout(r, 35));
  try {
    process.kill(-pid, "SIGKILL");
  } catch (e) {
    if (e.code !== "ESRCH") throw e;
  }
  for (let i = 0; i < 30; i++) {
    if (
      process.platform === "linux"
        ? (await processGroupMembers(pid)).length === 0
        : !alive(pid)
    )
      return true;
    await new Promise((r) => setTimeout(r, 10));
  }
  return false;
}
function parseResult(stdout) {
  let parsed;
  for (const line of stdout.trim().split("\n").reverse()) {
    try {
      parsed = JSON.parse(line);
      break;
    } catch {}
  }
  return parsed && typeof parsed === "object" && !Array.isArray(parsed)
    ? parsed
    : null;
}
function parseMetrics(stdout, specs) {
  const parsed = parseResult(stdout);
  if (!parsed) return [];
  return specs
    .map((spec) => ({
      name: spec.name,
      direction: spec.direction,
      units: spec.units ?? null,
      value: parsed[spec.name],
    }))
    .filter((m) => typeof m.value === "number" && Number.isFinite(m.value));
}
export async function runExperiment({
  cwd,
  authorizedCwd = cwd,
  artifactRoot,
  argv,
  inputs = {},
  metrics = [],
  seed = null,
  protocolHash = null,
  benchmarkId = "default",
  dataset = null,
  split = null,
  stage = "manual",
  ideaId = null,
  methodRevision = 0,
  parentExperimentIds = [],
  runId = null,
  projectId = null,
  timeoutMs = 60000,
  maxOutputBytes = 1048576,
  signal,
  env = {},
  onSpawn,
  admit,
  isolation = "supervised",
  id = randomUUID(),
}) {
  if (process.platform === "win32")
    fail(
      "RUNNER_UNAVAILABLE",
      "Owned POSIX process groups are unavailable on this platform",
    );
  if (
    !Array.isArray(argv) ||
    argv.length === 0 ||
    argv.length > 256 ||
    argv.some((x) => typeof x !== "string" || x.includes("\0"))
  )
    fail("INVALID_INPUT", "Experiment argv must be a non-empty string array");
  if (
    !Number.isInteger(timeoutMs) ||
    timeoutMs < 1 ||
    timeoutMs > 86400000 ||
    !Number.isInteger(maxOutputBytes) ||
    maxOutputBytes < 1 ||
    maxOutputBytes > 100000000
  )
    fail("INVALID_INPUT", "Invalid experiment time/output bounds");
  const root = await fs.realpath(authorizedCwd);
  cwd = await fs.realpath(cwd);
  if (!within(root, cwd))
    fail("PATH_ESCAPE", "Experiment cwd escapes project authorization");
  if (signal?.aborted) fail("CANCELLED", "Experiment cancelled before launch");
  const before = await hashInputs(cwd, inputs);
  const relative = `experiments/${id}`;
  const dir = await safePath(artifactRoot, relative, { allowMissing: true });
  await fs.mkdir(dir, { recursive: true });
  const frozenHashes = {};
  const frozenDir = path.join(dir, "inputs");
  await fs.mkdir(frozenDir, { recursive: true });
  for (const record of Object.values(before).flat()) {
    const destination = await safePath(frozenDir, record.path, {
      allowMissing: true,
    });
    await fs.mkdir(path.dirname(destination), { recursive: true });
    await fs.copyFile(await safePath(cwd, record.path), destination);
    const sha256 = hash(await fs.readFile(destination));
    if (sha256 !== record.sha256)
      fail("INPUT_CHANGED", "Input changed while freezing experiment");
    frozenHashes[`${relative}/inputs/${record.path}`] = sha256;
  }
  const stdout = `${relative}/stdout.txt`,
    stderr = `${relative}/stderr.txt`;
  let startedAt = new Date().toISOString();
  let bytes = 0,
    out = "",
    status = "running",
    cleanupVerified = false,
    pid = null,
    spawnError = null,
    timer,
    stopPromise;
  // Only process and scientific environment is recorded; inherited environment may contain secrets.
  const allowedEnv = {
    PATH: process.env.PATH,
    LANG: process.env.LANG ?? "C.UTF-8",
    ...env,
  };
  if (Object.values(env).some((v) => typeof v !== "string"))
    fail("INVALID_INPUT", "Environment values must be strings");
  if (!["supervised", "bwrap"].includes(isolation))
    fail("INVALID_INPUT", "Unsupported isolation profile");
  let launchArgv = argv;
  if (isolation === "bwrap") {
    const outputDir = path.join(dir, "output");
    await fs.mkdir(outputDir, { mode: 0o700 });
    let executable = argv[0];
    if (!path.isAbsolute(executable)) {
      for (const entry of (allowedEnv.PATH ?? "").split(path.delimiter)) {
        try {
          executable = await fs.realpath(path.join(entry, argv[0]));
          break;
        } catch {}
      }
    } else executable = await fs.realpath(executable);
    const executableMount =
      path.isAbsolute(executable) &&
      !within("/usr", executable) &&
      !within(cwd, executable)
        ? ["--ro-bind", executable, executable]
        : [];
    launchArgv = [
      "/usr/bin/bwrap",
      "--tmpfs",
      "/",
      "--ro-bind",
      "/usr",
      "/usr",
      "--ro-bind",
      "/bin",
      "/bin",
      "--ro-bind",
      "/lib",
      "/lib",
      "--ro-bind",
      "/lib64",
      "/lib64",
      "--proc",
      "/proc",
      "--dev",
      "/dev",
      "--tmpfs",
      "/tmp",
      "--ro-bind",
      frozenDir,
      cwd,
      "--bind",
      outputDir,
      "/output",
      "--chdir",
      cwd,
      "--unshare-all",
      "--die-with-parent",
      ...executableMount,
      "--",
      executable,
      ...argv.slice(1),
    ];
  }
  const outFd = await fs.open(
    await safePath(artifactRoot, stdout, { allowMissing: true }),
    "wx",
    0o600,
  );
  const errFd = await fs.open(
    await safePath(artifactRoot, stderr, { allowMissing: true }),
    "wx",
    0o600,
  );
  let child;
  try {
    if (signal?.aborted)
      fail("CANCELLED", "Experiment cancelled before admission");
    const launch = () => {
      startedAt = new Date().toISOString();
      return spawn(launchArgv[0], launchArgv.slice(1), {
        cwd,
        env: allowedEnv,
        detached: true,
        stdio: ["ignore", "pipe", "pipe"],
        shell: false,
      });
    };
    child = admit ? await admit(launch) : launch();
  } catch (error) {
    await outFd.close();
    await errFd.close();
    throw error;
  }
  pid = child.pid ?? null;
  const stop = (reason) => {
    if (status === "running") {
      status = reason;
      stopPromise = stopOwnedGroup(pid);
    }
  };
  const abort = () => stop("cancelled");
  signal?.addEventListener("abort", abort, { once: true });
  timer = setTimeout(() => stop("timed_out"), timeoutMs);
  const writes = [];
  function output(chunk, fd, isOut) {
    const available = Math.max(0, maxOutputBytes - bytes);
    const part = chunk.subarray(0, available);
    bytes += part.length;
    if (part.length) {
      writes.push(fd.write(part));
      if (isOut) out += part.toString("utf8");
    }
    if (chunk.length > available) stop("output_limit");
  }
  child.stdout.on("data", (b) => output(b, outFd, true));
  child.stderr.on("data", (b) => output(b, errFd, false));
  const closed = new Promise((resolve) => {
    child.on("error", (e) => {
      spawnError = { code: e.code ?? "SPAWN_ERROR", message: e.message };
    });
    child.on("close", (code, exitSignal) => resolve({ code, exitSignal }));
  });
  try {
    if (pid)
      await onSpawn?.({ pid, processGroup: pid, id, startedAt, argv, cwd });
  } catch (e) {
    stop("spawn_record_error");
    spawnError = { code: e.code ?? "SPAWN_RECORD_ERROR", message: e.message };
  }
  const { code, exitSignal } = await closed;
  clearTimeout(timer);
  signal?.removeEventListener("abort", abort);
  // A parent exiting successfully must not leave training descendants behind.
  if (stopPromise) cleanupVerified = await stopPromise;
  else cleanupVerified = await stopOwnedGroup(pid);
  await Promise.all(writes);
  await outFd.sync();
  await errFd.sync();
  await outFd.close();
  await errFd.close();
  if (status === "running")
    status = spawnError
      ? "execution_error"
      : code === 0
        ? "completed"
        : "failed";
  let after;
  try {
    after = await hashInputs(cwd, inputs);
  } catch {
    after = null;
  }
  const outputHashes = {};
  let outputBytes = 0;
  async function captureOutput(relativePath) {
    const file = await safePath(artifactRoot, relativePath);
    const stat = await fs.stat(file);
    if (stat.isDirectory()) {
      for (const name of await fs.readdir(file))
        await captureOutput(`${relativePath}/${name}`);
    } else if (stat.isFile()) {
      outputBytes += stat.size;
      if (outputBytes > maxOutputBytes) {
        status = "output_limit";
        return;
      }
      outputHashes[relativePath] = hash(await fs.readFile(file));
    }
  }
  if (isolation === "bwrap") await captureOutput(`${relative}/output`);
  const receipt = {
    schemaVersion: 1,
    id,
    projectId,
    runId,
    stage,
    ideaId,
    methodRevision,
    parentExperimentIds,
    argv,
    cwd,
    inputs: before,
    inputHashesAfter: after,
    inputsUnchanged: after !== null && hash(before) === hash(after),
    protocolHash,
    benchmarkId,
    dataset,
    split,
    environment: env,
    seed,
    startedAt,
    endedAt: new Date().toISOString(),
    pid,
    processGroup: pid,
    exitCode: code,
    signal: exitSignal,
    status,
    spawnError,
    cleanupVerified,
    confinement:
      isolation === "bwrap" ? "bwrap-readonly-inputs" : "supervised-unconfined",
    isolationProfile:
      isolation === "bwrap"
        ? {
            network: false,
            writableRoots: ["/output", "/tmp"],
            readOnlyRoots: ["/usr", "/bin", "/lib", "/lib64", cwd],
            minimalRoot: true,
          }
        : null,
    integrityEligible:
      isolation === "bwrap" &&
      status === "completed" &&
      cleanupVerified &&
      after !== null &&
      hash(before) === hash(after) &&
      ["code", "evaluator", "data"].every((k) => before[k]?.length),
    parserVersion: "json-line-metrics/1",
    result: status === "completed" ? parseResult(out) : null,
    stdout,
    stderr,
    metrics: status === "completed" ? parseMetrics(out, metrics) : [],
    artifactHashes: {
      ...frozenHashes,
      ...outputHashes,
      [stdout]: hash(await fs.readFile(path.join(artifactRoot, stdout))),
      [stderr]: hash(await fs.readFile(path.join(artifactRoot, stderr))),
    },
  };
  receipt.receiptHash = hash(receipt);
  await atomicJson(
    await safePath(artifactRoot, `${relative}/receipt.json`, {
      allowMissing: true,
    }),
    receipt,
  );
  return receipt;
}
export async function verifyReceipt(receipt, { artifactRoot }) {
  try {
    const { receiptHash, ...body } = receipt;
    if (hash(body) !== receiptHash) return false;
    for (const [file, expected] of Object.entries(receipt.artifactHashes))
      if (
        hash(await fs.readFile(await safePath(artifactRoot, file))) !== expected
      )
        return false;
    const saved = JSON.parse(
      await fs.readFile(
        await safePath(artifactRoot, `experiments/${receipt.id}/receipt.json`),
        "utf8",
      ),
    );
    return hash(saved) === hash(receipt);
  } catch {
    return false;
  }
}
