import fs from "node:fs/promises";
import path from "node:path";
import { createHash, randomUUID } from "node:crypto";

export const hash = (value) =>
  createHash("sha256")
    .update(
      typeof value === "string" || Buffer.isBuffer(value)
        ? value
        : JSON.stringify(value),
    )
    .digest("hex");
export const clone = (value) => structuredClone(value);
export function fail(code, message) {
  throw Object.assign(new Error(message), { code });
}
export function text(value, name, max = 1000000) {
  if (typeof value !== "string" || !value.trim() || value.length > max)
    fail(
      "INVALID_INPUT",
      `${name} must be non-empty text (at most ${max} characters)`,
    );
  return value;
}
export function identifier(value) {
  if (typeof value !== "string" || !/^[-a-zA-Z0-9_]{1,100}$/.test(value))
    fail("INVALID_ID", "Invalid identifier");
  return value;
}
export const within = (root, file) =>
  file === root || file.startsWith(root + path.sep);
/** One lexical identity is used for authorization, writes, registry and citations. */
export function canonicalPath(relative) {
  if (
    typeof relative !== "string" ||
    !relative ||
    path.isAbsolute(relative) ||
    relative.includes("\0") ||
    relative.includes("\\") ||
    relative.split("/").includes("..")
  )
    fail("PATH_ESCAPE", "Artifact path must be project-relative");
  const canonical = relative
    .split("/")
    .filter((part) => part && part !== ".")
    .join("/");
  if (!canonical)
    fail("PATH_ESCAPE", "Artifact path must name a project-relative file");
  return canonical;
}
// Reject every symlink, even an in-root link.
export async function safePath(root, relative, { allowMissing = false } = {}) {
  relative = canonicalPath(relative);
  const base = await fs.realpath(root);
  let current = base;
  for (const part of relative.split("/").filter((x) => x && x !== ".")) {
    current = path.join(current, part);
    try {
      const st = await fs.lstat(current);
      if (st.isSymbolicLink())
        fail("PATH_ESCAPE", "Symbolic links are not authorized");
    } catch (e) {
      if (e.code === "ENOENT" && allowMissing) continue;
      throw e;
    }
  }
  if (!within(base, current))
    fail("PATH_ESCAPE", "Path escapes authorized root");
  return current;
}
export async function atomicJson(file, value) {
  await fs.mkdir(path.dirname(file), { recursive: true });
  const temp = `${file}.${randomUUID()}.tmp`;
  const fd = await fs.open(temp, "wx", 0o600);
  try {
    await fd.writeFile(JSON.stringify(value, null, 2));
    await fd.sync();
  } finally {
    await fd.close();
  }
  await fs.rename(temp, file);
  const dir = await fs.open(path.dirname(file), "r");
  try {
    await dir.sync();
  } finally {
    await dir.close();
  }
}

export async function createStore(root) {
  await fs.mkdir(root, { recursive: true });
  root = await fs.realpath(root);
  let closed = false;
  const queues = new Map();
  const lock = path.join(root, ".research-lock");
  let lockFd;
  try {
    lockFd = await fs.open(lock, "wx", 0o600);
  } catch (e) {
    if (e.code !== "EEXIST") throw e;
    let owner;
    try {
      owner = JSON.parse(await fs.readFile(lock, "utf8"));
    } catch {
      fail("STORE_LOCKED", "Research store lock requires manual inspection");
    }
    try {
      process.kill(owner.pid, 0);
      fail("STORE_LOCKED", "Research store already has an active owner");
    } catch (err) {
      if (err.code !== "ESRCH") throw err;
    }
    await fs.unlink(lock);
    lockFd = await fs.open(lock, "wx", 0o600);
  }
  await lockFd.writeFile(
    JSON.stringify({ pid: process.pid, startedAt: new Date().toISOString() }),
  );
  const projectRoot = async (id) => safePath(root, identifier(id));
  async function load(id) {
    const dir = await projectRoot(id);
    const bytes = await fs.readFile(
      await safePath(dir, "events.jsonl"),
      "utf8",
    );
    const lines = bytes.split("\n");
    let last = null;
    let previous = "";
    let goodBytes = 0;
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      if (!line) continue;
      let row;
      try {
        row = JSON.parse(line);
      } catch {
        if (i === lines.length - 1) {
          await fs.truncate(path.join(dir, "events.jsonl"), goodBytes);
          break;
        }
        fail("JOURNAL_CORRUPT", "Invalid committed journal record");
      }
      const { checksum, ...body } = row;
      if (
        hash(body) !== checksum ||
        body.previous !== previous ||
        body.state.id !== id ||
        body.state.schemaVersion !== 1 ||
        body.state.revision !== (last?.revision ?? -1) + 1
      )
        fail("JOURNAL_CORRUPT", "Journal hash/revision chain is invalid");
      last = body.state;
      previous = checksum;
      goodBytes += Buffer.byteLength(line + "\n");
    }
    if (!last) fail("JOURNAL_CORRUPT", "Project has no committed state");
    let manifest;
    try {
      manifest = JSON.parse(
        await fs.readFile(await safePath(dir, "research.json"), "utf8"),
      );
    } catch (e) {
      if (e.code === "PATH_ESCAPE") throw e;
    }
    if (!manifest || hash(manifest) !== hash(last))
      await atomicJson(
        await safePath(dir, "research.json", { allowMissing: true }),
        last,
      );
    return clone(last);
  }
  async function save(state, event) {
    const dir = await projectRoot(state.id);
    let previous = "";
    try {
      const bytes = await fs.readFile(
        await safePath(dir, "events.jsonl"),
        "utf8",
      );
      const lines = bytes.trim().split("\n");
      if (bytes.trim()) previous = JSON.parse(lines.at(-1)).checksum;
    } catch (e) {
      if (e.code !== "ENOENT") throw e;
    }
    const body = { schemaVersion: 1, previous, event, state };
    const row = { ...body, checksum: hash(body) };
    const fd = await fs.open(
      await safePath(dir, "events.jsonl", { allowMissing: true }),
      "a",
      0o600,
    );
    try {
      await fd.writeFile(JSON.stringify(row) + "\n");
      await fd.sync();
    } finally {
      await fd.close();
    }
    await atomicJson(
      await safePath(dir, "research.json", { allowMissing: true }),
      state,
    );
    return clone(state);
  }
  async function create(state) {
    await fs.mkdir(path.join(root, identifier(state.id)), { mode: 0o700 });
    return save(state, { type: "created", at: new Date().toISOString() });
  }
  async function exclusive(id, fn) {
    if (closed) fail("SERVICE_DISPOSED", "Research service has been disposed");
    identifier(id);
    const old = queues.get(id) || Promise.resolve();
    const next = old.catch(() => {}).then(fn);
    queues.set(id, next);
    try {
      return await next;
    } finally {
      if (queues.get(id) === next) queues.delete(id);
    }
  }
  return {
    root,
    projectRoot,
    load,
    save,
    create,
    exclusive,
    async list() {
      const entries = await fs.readdir(root, { withFileTypes: true });
      const out = [];
      for (const e of entries)
        if (e.isDirectory() && /^[-a-zA-Z0-9_]+$/.test(e.name))
          out.push(await load(e.name));
      return out;
    },
    async close() {
      if (closed) return;
      closed = true;
      await Promise.allSettled([...queues.values()]);
      await lockFd.close();
      await fs.unlink(lock);
    },
  };
}
