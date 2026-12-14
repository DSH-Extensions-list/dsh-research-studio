/** Download the frozen export rather than silently substituting newer project files. */
import { createHash } from "node:crypto";
import path from "node:path";
import { writeZip } from "./export-zip.js";

export async function buildExportArchive(
  service,
  projectId,
  exportId,
  { maxBytes = 100 * 1024 * 1024 } = {},
) {
  const project = await service.load(projectId);
  const exported = project.exports?.find((item) => item.id === exportId);
  if (!exported) throw new Error("Choose an existing versioned export");
  const source = await service.readArtifact(projectId, exported.path);
  const manifest = JSON.parse(source.content);
  if (!Array.isArray(manifest.files) || manifest.files.length > 60_000)
    throw new Error("Invalid export manifest");
  const entries = [{ name: "manifest.json", data: source.content }];
  let total = Buffer.byteLength(source.content);
  const names = new Set();
  for (const file of manifest.files) {
    if (
      typeof file.path !== "string" ||
      path.posix.isAbsolute(file.path) ||
      file.path.includes("\\") ||
      file.path.includes("\0") ||
      path.posix.normalize(file.path) !== file.path ||
      file.path.startsWith("../") ||
      file.path === ".." ||
      names.has(file.path)
    )
      throw new Error("Export file path must be unique and project-relative");
    names.add(file.path);
    if (total + (file.bytes ?? 0) > maxBytes)
      throw new Error(
        "ZIP download exceeds the 100 MiB download limit; the complete export remains in local storage",
      );
    const frozenPath = file.bundlePath ?? file.path;
    if (
      file.bundlePath &&
      file.bundlePath !== `exports/${exportId}/files/${file.path}`
    )
      throw new Error("Invalid frozen export path");
    const artifact = await service.readArtifact(projectId, frozenPath, {
      hash: file.sha256,
      encoding: "base64",
    });
    const bytes = Buffer.from(
      artifact.content,
      artifact.encoding === "base64" ? "base64" : "utf8",
    );
    if (createHash("sha256").update(bytes).digest("hex") !== file.sha256)
      throw new Error("Export payload does not match its frozen manifest hash");
    total += bytes.length;
    if (total > maxBytes)
      throw new Error("ZIP download exceeds the download size limit");
    entries.push({
      name: `files/${file.path}`,
      data: bytes,
      compress: artifact.encoding !== "base64",
    });
  }
  const bytes = writeZip(entries);
  return {
    bytes,
    filename: `research-${project.id ?? projectId}-${exportId}.zip`,
    hash: createHash("sha256").update(bytes).digest("hex"),
  };
}

export function createDownloadHandler({ connection, service }) {
  return async (req, res, peer) => {
    const admission = peer === undefined ? connection?.admit?.(req) : { peer };
    if (
      !admission ||
      "rejection" in admission ||
      admission.peer?.principal?.kind !== "owner"
    ) {
      res.writeHead(admission?.rejection ?? 403, {
        "content-type": "text/plain",
      });
      res.end("Authenticated DSH owner required");
      return;
    }
    if (req.method !== "GET") {
      res.writeHead(405);
      res.end();
      return;
    }
    try {
      const url = new URL(req.url, "http://localhost");
      const result = await buildExportArchive(
        service,
        url.searchParams.get("projectId"),
        url.searchParams.get("exportId"),
      );
      res.writeHead(200, {
        "content-type": "application/zip",
        "content-disposition": `attachment; filename="${result.filename}"`,
        "content-length": result.bytes.length,
        "cache-control": "no-store",
        "x-content-type-options": "nosniff",
        "x-research-sha256": result.hash,
      });
      res.end(result.bytes);
    } catch (error) {
      res.writeHead(400, {
        "content-type": "text/plain; charset=utf-8",
        "cache-control": "no-store",
      });
      res.end(String(error.message ?? error));
    }
  };
}
