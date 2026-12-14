/** Authenticated workbench commands. UI and tools share the research service. */
import { randomUUID } from "node:crypto";
import { createDownloadHandler } from "./export-download.js";

const fail = (code, message) => {
  throw Object.assign(new Error(message), { code });
};
const publicProject = (project) => {
  const value = structuredClone(project);
  delete value.idempotency;
  return value;
};
function reply(res, status, value) {
  res.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
    "x-content-type-options": "nosniff",
  });
  res.end(JSON.stringify(value));
}
async function bodyOf(req) {
  if (!(req.headers["content-type"] ?? "").startsWith("application/json"))
    fail("BAD_CONTENT_TYPE", "Use application/json");
  let size = 0;
  const chunks = [];
  for await (const chunk of req) {
    const bytes = Buffer.from(chunk);
    size += bytes.length;
    if (size > 4 * 1024 * 1024) fail("BODY_TOO_LARGE", "Request exceeds 4 MiB");
    chunks.push(bytes);
  }
  let body;
  try {
    body = JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    fail("BAD_JSON", "Invalid JSON request");
  }
  if (!body || typeof body !== "object" || Array.isArray(body))
    fail("BAD_JSON", "Request must be an object");
  return body;
}

/** The route deliberately accepts authenticated owner Peers only. */
export function createApiHandler({
  connection,
  service,
  adapter,
  defaultCwd,
  capabilities = () => ({}),
}) {
  const bindings = new Map();
  async function ensureSession(project) {
    let pending = bindings.get(project.id);
    if (!pending) {
      pending = (async () => {
        const current = await service.load(project.id);
        if (current.sessionId) return current;
        const sessionId = await adapter.createSession(current);
        const latest = await service.load(project.id);
        return service.command(project.id, {
          action: "bind",
          sessionId,
          expectedRevision: latest.revision,
          idempotencyKey: `native-bind-${sessionId}`,
        });
      })().finally(() => bindings.delete(project.id));
      bindings.set(project.id, pending);
    }
    return pending;
  }
  return async (req, res, peer) => {
    const admission = peer === undefined ? connection?.admit?.(req) : { peer };
    if (!admission || "rejection" in admission)
      return reply(res, admission?.rejection ?? 503, {
        ok: false,
        error: {
          code: "AUTH_REQUIRED",
          message: "Authenticated DSH owner connection required",
        },
      });
    if (admission.peer?.principal?.kind !== "owner")
      return reply(res, 403, {
        ok: false,
        error: {
          code: "OWNER_REQUIRED",
          message: "Research Studio is available to the DSH owner",
        },
      });
    if (req.method !== "POST")
      return reply(res, 405, {
        ok: false,
        error: { code: "METHOD", message: "Use POST" },
      });
    try {
      const body = await bodyOf(req);
      let value;
      if (body.operation === "list")
        value = {
          projects: (await service.list()).map(publicProject),
          defaultCwd,
          capabilities: capabilities(),
        };
      else if (body.operation === "create") {
        const sessionId = body.sessionId
          ? await adapter.validateSession(body.sessionId)
          : undefined;
        const project = await service.create({
          title: body.title,
          question: body.question,
          cwd: body.cwd || defaultCwd,
          policy: body.policy,
          sessionId,
          idempotencyKey: body.idempotencyKey ?? randomUUID(),
        });
        value = publicProject(await ensureSession(project));
      } else if (body.operation === "load")
        value = publicProject(await service.load(body.projectId));
      else if (body.operation === "command") {
        const command = body.command;
        if (!command || typeof command !== "object" || Array.isArray(command))
          fail("INVALID_INPUT", "command is required");
        if (command.action === "bind")
          fail("OWNERSHIP", "Native session binding is owned by the host");
        const project = await service.load(body.projectId);
        value = publicProject(
          await service.command(body.projectId, {
            ...command,
            ownerSessionId: project.sessionId,
          }),
        );
      } else if (body.operation === "artifact")
        value = await service.readArtifact(body.projectId, body.path, {
          hash: body.hash,
          revision: body.revision,
        });
      else if (["chat", "messages", "stop"].includes(body.operation)) {
        const project = await ensureSession(await service.load(body.projectId));
        if (body.operation === "chat")
          value = await adapter.chat(project, {
            text: body.text,
            requestId: body.requestId,
            runId: body.runId,
            stage: body.stage,
            artifact: body.artifact,
            artifactHash: body.artifactHash,
            artifactRevision: body.artifactRevision,
            artifactLine: body.artifactLine,
            clientTimeZone: body.clientTimeZone,
          });
        if (body.operation === "messages")
          value = await adapter.messages(project);
        if (body.operation === "stop") value = await adapter.stop(project);
      } else fail("UNKNOWN_OPERATION", "Unknown Research Studio operation");
      reply(res, 200, { ok: true, value });
    } catch (error) {
      const code = error.code ?? "REQUEST_FAILED";
      reply(res, /REVISION|CONFLICT|BUSY|LOCKED/.test(code) ? 409 : 400, {
        ok: false,
        error: { code, message: String(error.message ?? error) },
      });
    }
  };
}

/** Register through the host lifecycle; raw web routes do not inherit auth automatically. */
export function registerRoutes(ctx, options) {
  ctx.effect(() =>
    ctx.webServer.register({
      kind: "exact",
      path: "/research-studio/api",
      handler: createApiHandler(options),
    }),
  );
  ctx.effect(() =>
    ctx.webServer.register({
      kind: "exact",
      path: "/research-studio/download",
      handler: createDownloadHandler(options),
    }),
  );
}
