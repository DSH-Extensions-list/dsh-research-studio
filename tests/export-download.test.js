import test from "node:test";
import { createHash } from "node:crypto";
const oldHash = createHash("sha256").update("historic source").digest("hex");
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { buildExportArchive } from "../src/export-download.js";

test("download ZIP contains the exact exported historical bytes and an independent reader opens it", async (t) => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "research-zip-"));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const manifest = {
    files: [{ path: "notes/source.md", sha256: oldHash, bytes: 15 }],
  };
  let readOld = false;
  const service = {
    load: async () => ({
      id: "project",
      exports: [{ id: "export", path: "exports/export/manifest.json" }],
    }),
    readArtifact: async (id, file, options) => {
      if (file.endsWith("manifest.json"))
        return { content: JSON.stringify(manifest), encoding: "utf8" };
      assert.equal(options.hash, oldHash);
      readOld = true;
      return { content: "historic source", encoding: "utf8" };
    },
  };
  const result = await buildExportArchive(service, "project", "export");
  assert.equal(readOld, true);
  assert.match(result.filename, /\.zip$/);
  const zip = path.join(root, "export.zip");
  await fs.writeFile(zip, result.bytes);
  const output = execFileSync(
    "python3",
    [
      "-c",
      'import zipfile,sys; z=zipfile.ZipFile(sys.argv[1]); assert z.testzip() is None; print(z.read("files/notes/source.md").decode()); print("manifest.json" in z.namelist())',
      zip,
    ],
    { encoding: "utf8" },
  );
  assert.equal(output.trim(), "historic source\nTrue");
});
test("download refuses a manifest path escape and refuses oversized archive before reading payload", async () => {
  const service = {
    load: async () => ({
      exports: [{ id: "e", path: "exports/e/manifest.json" }],
    }),
    readArtifact: async () => ({
      content: JSON.stringify({
        files: [{ path: "../../escape", sha256: "x", bytes: 1 }],
      }),
    }),
  };
  await assert.rejects(buildExportArchive(service, "p", "e"), /path|relative/i);
  service.readArtifact = async () => ({
    content: JSON.stringify({
      files: [{ path: "a", sha256: "x", bytes: 100 }],
    }),
  });
  await assert.rejects(
    buildExportArchive(service, "p", "e", { maxBytes: 10 }),
    /limit|large/i,
  );
});

test("actual experiment receipt and source hash survive a versioned ZIP export", async (t) => {
  const { createResearchService } = await import("../src/service.js");
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "research-actual-zip-"));
  const cwd = path.join(root, "cwd");
  await fs.mkdir(cwd);
  const service = await createResearchService({
    root: path.join(root, "research"),
    dispatch: async () => ({}),
  });
  t.after(async () => {
    await service.dispose();
    await fs.rm(root, { recursive: true, force: true });
  });
  let p = await service.create({
    title: "ZIP boundary",
    question: "Local archive transport",
    cwd,
    sessionId: "zip-session",
    policy: { maxExecutionRetries: 0 },
  });
  const command = async (action, extra = {}) => {
    p = await service.load(p.id);
    p = await service.command(p.id, {
      action,
      expectedRevision: p.revision,
      idempotencyKey: crypto.randomUUID(),
      ...extra,
    });
    return p;
  };
  await command("record", { path: "notes/source.txt", content: "old source" });
  await fs.writeFile(path.join(cwd, "data.bin"), Buffer.from([255, 0, 128]));
  await command("source_import", { sources: [{ path: "data.bin" }] });
  await command("start");
  for (let i = 0; i < 300; i++) {
    p = await service.load(p.id);
    if (p.status === "execution_error") break;
    await new Promise((r) => setTimeout(r, 10));
  }
  await command("experiment", {
    stage: "manual",
    experiment: {
      argv: [
        process.execPath,
        "-e",
        "console.log(JSON.stringify({accuracy:0.5}))",
      ],
    },
  });
  for (let i = 0; i < 300; i++) {
    p = await service.load(p.id);
    if (p.status === "paused" && !p.pendingExperiment && p.experiments.length)
      break;
    await new Promise((r) => setTimeout(r, 10));
  }
  assert.equal(p.experiments.length, 1);
  await command("export");
  const e = p.exports.at(-1);
  await command("record", { path: "notes/source.txt", content: "new source" });
  const receipt = p.files.find((f) => f.path.endsWith("/receipt.json"));
  await fs.rm(path.join(root, "research", p.id, receipt.path));
  const archive = await buildExportArchive(service, p.id, e.id);
  const zip = path.join(root, "actual.zip");
  await fs.writeFile(zip, archive.bytes);
  const actual = execFileSync(
    "python3",
    [
      "-c",
      'import zipfile,sys; z=zipfile.ZipFile(sys.argv[1]); assert z.testzip() is None; assert any(z.read(n)==bytes([255,0,128]) for n in z.namelist()); assert z.read("files/notes/source.txt")==b"old source"; print(len([n for n in z.namelist() if n.endswith("/receipt.json")]))',
      zip,
    ],
    { encoding: "utf8" },
  );
  assert.equal(actual.trim(), "1");
});
