import test from "node:test";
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
    files: [{ path: "notes/source.md", sha256: "old-hash", bytes: 15 }],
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
      assert.equal(options.hash, "old-hash");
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
