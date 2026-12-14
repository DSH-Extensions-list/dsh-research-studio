import test from "node:test";
import assert from "node:assert/strict";
import { Readable } from "node:stream";
import { createApiHandler } from "../src/routes.js";
const req = (body) =>
  Object.assign(Readable.from([JSON.stringify(body)]), {
    method: "POST",
    url: "/research-studio/api",
    headers: { "content-type": "application/json", host: "127.0.0.1" },
  });
async function invoke(handler, body, peer) {
  let status, result;
  await handler(req(body), {
    writeHead: (s) => {
      status = s;
    },
    end: (b) => {
      result = JSON.parse(b);
    },
  }, peer);
  return { status, result };
}
test("Research endpoint rejects unauthenticated and non-owner callers before reading files", async () => {
  let touched = false;
  const h = createApiHandler({
    connection: { admit: () => ({ rejection: 401 }) },
    service: {
      list: () => {
        touched = true;
      },
    },
  });
  const r = await invoke(h, { operation: "list" });
  assert.equal(r.status, 401);
  assert.equal(touched, false);
});
test("native project session creation is deduplicated across repeated create receipt", async () => {
  let p = { id: "p", revision: 0, cwd: "/tmp/study" },
    created = 0;
  const h = createApiHandler({
    connection: { admit: () => ({ peer: { principal: { kind: "owner" } } }) },
    service: {
      create: async () => ({ ...p }),
      load: async () => ({ ...p }),
      command: async (id, c) => {
        p = { ...p, sessionId: c.sessionId, revision: p.revision + 1 };
        return p;
      },
    },
    adapter: {
      createSession: async () => {
        created++;
        return "native";
      },
    },
    defaultCwd: "/tmp/study",
  });
  const a = await invoke(h, {
    operation: "create",
    title: "Study",
    question: "Question",
    idempotencyKey: "same",
  });
  const b = await invoke(h, {
    operation: "create",
    title: "Study",
    question: "Question",
    idempotencyKey: "same",
  });
  assert.equal(a.result.value.sessionId, "native");
  assert.equal(b.result.value.sessionId, "native");
  assert.equal(created, 1);
});
test("command route owns project binding and propagates revision conflict honestly", async () => {
  const h = createApiHandler({
    connection: { admit: () => ({ peer: { principal: { kind: "owner" } } }) },
    service: {
      load: async () => ({ id: "p", sessionId: "native" }),
      command: async () => {
        throw Object.assign(Error("Changed since loaded"), {
          code: "STALE_REVISION",
        });
      },
    },
  });
  const r = await invoke(h, {
    operation: "command",
    projectId: "p",
    command: { action: "start", expectedRevision: 1, idempotencyKey: "x" },
  });
  assert.equal(r.status, 409);
  assert.equal(r.result.ok, false);
  assert.equal(r.result.error.code, "STALE_REVISION");
});
test("unknown operation cannot reach native session commands", async () => {
  const h = createApiHandler({
    connection: { admit: () => ({ peer: { principal: { kind: "owner" } } }) },
    service: {},
  });
  const r = await invoke(h, { operation: "raw_shell" });
  assert.equal(r.status, 400);
});

test('Research Studio consumes the admitted owner and refuses guests before listing', async () => {
  let reads = 0;
  const handler = createApiHandler({
    connection: { admit: () => { throw Error('unexpected second admission'); } },
    service: { list: async () => { reads++; return []; } },
  });
  for (const [kind, status] of [['guest', 403], ['owner', 200]]) {
    const result = await invoke(handler, { operation: 'list' }, { principal: { kind } });
    assert.equal(result.status, status);
  }
  assert.equal(reads, 1);
});
