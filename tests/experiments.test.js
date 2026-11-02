import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { runExperiment, verifyReceipt } from "../src/experiments.js";
async function setup(t) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "research-experiment-"));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  await fs.mkdir(path.join(dir, "work"));
  await fs.mkdir(path.join(dir, "artifacts"));
  await fs.writeFile(
    path.join(dir, "work", "eval.js"),
    "console.log(JSON.stringify({accuracy:0.75}))",
  );
  return {
    dir,
    cwd: path.join(dir, "work"),
    artifactRoot: path.join(dir, "artifacts"),
  };
}
test("real toy execution produces bounded output, provenance hashes, parsed metric and honest isolation", async (t) => {
  const f = await setup(t);
  const receipt = await runExperiment({
    ...f,
    argv: [process.execPath, "eval.js"],
    inputs: { code: ["eval.js"], evaluator: ["eval.js"], data: ["eval.js"] },
    metrics: [{ name: "accuracy", direction: "maximize" }],
    seed: 7,
    protocolHash: "abc",
    stage: "baseline",
    timeoutMs: 3000,
    maxOutputBytes: 4096,
  });
  assert.equal(receipt.exitCode, 0);
  assert.equal(receipt.metrics[0].value, 0.75);
  assert.equal(receipt.confinement, "supervised-unconfined");
  assert.equal(receipt.integrityEligible, false);
  assert.equal(receipt.inputs.code[0].sha256.length, 64);
  assert.equal(
    await verifyReceipt(receipt, { artifactRoot: f.artifactRoot }),
    true,
  );
  await fs.writeFile(path.join(f.artifactRoot, receipt.stdout), "forged");
  assert.equal(
    await verifyReceipt(receipt, { artifactRoot: f.artifactRoot }),
    false,
  );
});
test("argv does not interpolate shell syntax and cwd/input symlink escapes fail", async (t) => {
  const f = await setup(t);
  const r = await runExperiment({
    ...f,
    argv: [
      process.execPath,
      "-e",
      "console.log(process.argv[1])",
      "$(touch hacked)",
    ],
    timeoutMs: 1000,
  });
  assert.equal(r.exitCode, 0);
  assert.match(
    await fs.readFile(path.join(f.artifactRoot, r.stdout), "utf8"),
    /\$\(touch hacked\)/,
  );
  await assert.rejects(fs.access(path.join(f.cwd, "hacked")));
  await assert.rejects(
    runExperiment({
      ...f,
      cwd: path.dirname(f.cwd),
      authorizedCwd: f.cwd,
      argv: [process.execPath, "-e", ""],
    }),
    { code: "PATH_ESCAPE" },
  );
  await fs.symlink("/etc/passwd", path.join(f.cwd, "link"));
  await assert.rejects(
    runExperiment({
      ...f,
      argv: [process.execPath, "-e", ""],
      inputs: { code: ["link"] },
    }),
    { code: "PATH_ESCAPE" },
  );
});
test("timeout and cancellation terminate owned descendants and retain failure receipts", async (t) => {
  const f = await setup(t);
  const childScript = `const {spawn}=require('node:child_process');const c=spawn(process.execPath,['-e','setInterval(()=>{},1000)'],{stdio:'ignore'});console.log(c.pid);setInterval(()=>{},1000);`;
  const r = await runExperiment({
    ...f,
    argv: [process.execPath, "-e", childScript],
    timeoutMs: 150,
    maxOutputBytes: 1000,
  });
  assert.equal(r.status, "timed_out");
  assert.equal(r.cleanupVerified, true);
  assert.equal(r.integrityEligible, false);
  const a = new AbortController();
  setTimeout(() => a.abort(), 100);
  const cancelled = await runExperiment({
    ...f,
    argv: [process.execPath, "-e", "setInterval(()=>{},1000)"],
    signal: a.signal,
    timeoutMs: 2000,
  });
  assert.equal(cancelled.status, "cancelled");
  assert.equal(cancelled.cleanupVerified, true);
});
test("output limits kill runaway output and cannot parse truncated evidence into success", async (t) => {
  const f = await setup(t);
  const r = await runExperiment({
    ...f,
    argv: [
      process.execPath,
      "-e",
      `setInterval(()=>console.log('x'.repeat(10000)),0)`,
    ],
    maxOutputBytes: 256,
    timeoutMs: 3000,
  });
  assert.equal(r.status, "output_limit");
  assert.equal(r.metrics.length, 0);
  assert.ok((await fs.stat(path.join(f.artifactRoot, r.stdout))).size <= 256);
});

test("isolated bwrap runner freezes evaluator/data and exposes only owned output directory", async (t) => {
  const f = await setup(t);
  const r = await runExperiment({
    ...f,
    argv: [
      process.execPath,
      "-e",
      `const fs=require('fs');let frozen=false;try{fs.writeFileSync('eval.js','changed')}catch(e){frozen=e.code==='EROFS'||e.code==='EACCES'};fs.writeFileSync('/output/result.txt','owned output');console.log(JSON.stringify({accuracy:frozen?1:0}))`,
    ],
    inputs: { code: ["eval.js"], evaluator: ["eval.js"], data: ["eval.js"] },
    metrics: [{ name: "accuracy", direction: "maximize" }],
    isolation: "bwrap",
    timeoutMs: 5000,
  });
  assert.equal(r.status, "completed", JSON.stringify(r));
  assert.equal(r.metrics[0].value, 1);
  assert.equal(r.confinement, "bwrap-readonly-inputs");
  assert.equal(r.integrityEligible, true);
  assert.equal(
    await fs.readFile(path.join(f.cwd, "eval.js"), "utf8"),
    "console.log(JSON.stringify({accuracy:0.75}))",
  );
  assert.equal(
    await fs.readFile(
      path.join(f.artifactRoot, "experiments", r.id, "output", "result.txt"),
      "utf8",
    ),
    "owned output",
  );
});

test("receipt preserves frozen input bytes and hashes every owned output", async (t) => {
  const f = await setup(t);
  const r = await runExperiment({
    ...f,
    argv: [
      process.execPath,
      "-e",
      `require('fs').writeFileSync('/output/result.json','{"accuracy":1}');console.log('{"accuracy":1}')`,
    ],
    inputs: { code: ["eval.js"], evaluator: ["eval.js"], data: ["eval.js"] },
    isolation: "bwrap",
    timeoutMs: 3000,
  });
  const frozen = `experiments/${r.id}/inputs/eval.js`;
  assert.ok(r.artifactHashes[frozen]);
  assert.ok(r.artifactHashes[`experiments/${r.id}/output/result.json`]);
  await fs.writeFile(path.join(f.cwd, "eval.js"), "changed after execution");
  assert.equal(await verifyReceipt(r, { artifactRoot: f.artifactRoot }), true);
  assert.match(
    await fs.readFile(path.join(f.artifactRoot, frozen), "utf8"),
    /accuracy/,
  );
});

test("restart retains unresolved ownership when leader exited but inherited-stdio descendants survive", async (t) => {
  const { spawn } = await import("node:child_process");
  const { createResearchService } = await import("../src/service.js");
  const { stopOwnedGroup } = await import("../src/experiments.js");
  const f = await setup(t);
  const root = path.join(f.dir, "state");
  const serviceUrl = new URL("../src/service.js", import.meta.url).href;
  const source = `import {createResearchService} from ${JSON.stringify(serviceUrl)};const s=await createResearchService({root:${JSON.stringify(root)},dispatch:async()=>({})});let p=await s.create({title:'crash',question:'recovery',cwd:${JSON.stringify(f.cwd)},sessionId:'crash-session',policy:{maxExecutionRetries:0}});await s.command(p.id,{action:'start',expectedRevision:p.revision,idempotencyKey:'start'});while((p=await s.load(p.id)).status!=='execution_error')await new Promise(r=>setTimeout(r,5));await s.command(p.id,{action:'experiment',stage:'manual',expectedRevision:p.revision,idempotencyKey:'spawn',experiment:{argv:[${JSON.stringify(process.execPath)},'-e',"const c=require('node:child_process').spawn('/usr/bin/sleep',['30'],{stdio:'inherit'});console.log(c.pid);setTimeout(()=>process.exit(0),20);"]}});setInterval(()=>{},1000);`;
  const owner = spawn(process.execPath, ["--input-type=module", "-e", source], {
    stdio: ["ignore", "pipe", "pipe"],
  });
  let stderr = "";
  owner.stderr.on("data", (b) => (stderr += b));
  let p, group, reopened;
  try {
    for (let i = 0; i < 500; i++) {
      try {
        const projects = await fs.readdir(root);
        const id = projects.find((x) => !x.startsWith("."));
        if (id) {
          p = JSON.parse(
            await fs.readFile(path.join(root, id, "research.json"), "utf8"),
          );
          if (p.pendingExperiment?.pid) {
            group = p.pendingExperiment.processGroup;
            try {
              await fs.access(`/proc/${group}/stat`);
            } catch {
              break;
            }
          }
        }
      } catch {}
      await new Promise((r) => setTimeout(r, 10));
    }
    assert.ok(group, stderr);
    await assert.rejects(fs.access(`/proc/${group}/stat`));
    const output = await fs.readFile(
      path.join(
        root,
        p.id,
        "experiments",
        p.pendingExperiment.id,
        "stdout.txt",
      ),
      "utf8",
    );
    const descendant = Number(output.trim());
    assert.ok(descendant > 1);
    process.kill(descendant, 0);
    owner.kill("SIGKILL");
    await new Promise((resolve) => owner.once("exit", resolve));
    reopened = await createResearchService({
      root,
      dispatch: async () => ({}),
    });
    const recovered = await reopened.load(p.id);
    assert.equal(recovered.status, "cleanup_unverified");
    assert.equal(recovered.pendingExperiment.processGroup, group);
    for (const action of ["start", "resume", "experiment"])
      await assert.rejects(
        reopened.command(p.id, {
          action,
          expectedRevision: recovered.revision,
          idempotencyKey: `blocked-${action}`,
          experiment: { argv: [process.execPath, "-e", ""] },
        }),
        { code: "CLEANUP_UNVERIFIED" },
      );
    process.kill(descendant, 0);
    await stopOwnedGroup(group);
    await reopened.dispose();
    reopened = await createResearchService({
      root,
      dispatch: async () => ({}),
    });
    const reconciled = await reopened.load(p.id);
    assert.equal(reconciled.status, "paused");
    assert.equal(reconciled.pendingExperiment, null);
    assert.equal(reconciled.recovery.reconciliation.cleanupVerified, true);
  } finally {
    if (group) await stopOwnedGroup(group);
    owner.kill("SIGKILL");
    if (reopened) await reopened.dispose();
  }
});

test("native open-map schema never admits non-string experiment environment values", async (t) => {
  const f = await setup(t);
  await assert.rejects(
    runExperiment({
      ...f,
      argv: [process.execPath, "eval.js"],
      env: { INVALID: 7 },
      inputs: { code: ["eval.js"], evaluator: ["eval.js"], data: ["eval.js"] },
      metrics: [{ name: "accuracy", direction: "maximize" }],
      protocolHash: "fixture",
      stage: "baseline",
      timeoutMs: 1000,
      maxOutputBytes: 1024,
    }),
    /Environment values must be strings/,
  );
});
