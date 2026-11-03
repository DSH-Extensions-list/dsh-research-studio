/** Research tools register in the Research preset's scope, not global chat. */
import { defineTool } from "@deepseek-ai/dsh-tools";

function actor(exec, write = false) {
  const agent = exec.agent;
  if (!agent) throw new Error("Research tools require a native conversation");
  if (agent.session.header.origin === "subagent") {
    if (write)
      throw new Error(
        "Only the owning Research assistant can mutate project state; return a stage packet",
      );
    return agent.session.header.parentSession;
  }
  return agent.id;
}
async function projectFor(service, args, exec, write = false) {
  const owner = actor(exec, write);
  const project = args.projectId
    ? await service.load(args.projectId)
    : (await service.list()).find((p) => p.sessionId === owner);
  if (!project || project.sessionId !== owner)
    throw new Error("This conversation is not bound to that research project");
  return project;
}
const withoutKeys = (project) => {
  const p = structuredClone(project);
  delete p.idempotency;
  return p;
};

export function registerResearchTools(ctx, service) {
  const output = {
    schema: {
      type: "object",
      properties: { result: { type: "json", required: true } },
      additionalProperties: false,
    },
    render: (_args, value) => [
      { type: "text", text: JSON.stringify(value.result) },
    ],
  };
  const register = (tool) =>
    ctx.effect(() =>
      ctx.tools.register(
        defineTool({
          ...tool,
          output,
          presentCall: () => ({
            card: "generic",
            title: tool.name.replaceAll("_", " "),
          }),
          presentResult: () => ({ card: "generic" }),
        }),
      ),
    );
  register({
    name: "research_new",
    description:
      "Create and bind a durable research project to this native Research conversation. Does not start experiments.",
    parameters: {
      title: { type: "string", required: true },
      question: { type: "string", required: true },
      policy: { type: "json" },
      idempotencyKey: { type: "string" },
    },
    async execute(args, exec) {
      const owner = actor(exec, true);
      const existing = (await service.list()).find(
        (p) => p.sessionId === owner,
      );
      if (existing) return { result: withoutKeys(existing) };
      return {
        result: withoutKeys(
          await service.create({
            ...args,
            cwd: exec.agent.session.header.cwd,
            sessionId: owner,
          }),
        ),
      };
    },
  });
  register({
    name: "research_status",
    description:
      "Read this project/run, hypotheses, stage decisions, experiment receipts and audit state. Unknown evidence stays unknown.",
    parameters: { projectId: { type: "string" } },
    async execute(args, exec) {
      return { result: withoutKeys(await projectFor(service, args, exec)) };
    },
  });
  register({
    name: "research_source",
    description:
      "Read a registered text artifact with its immutable content hash. Defaults to 250 lines (60,000 characters maximum); use startLine/maxLines to page. Binary sources return metadata and extracted-text location. Cite the returned research: link with exact #L line numbers and state when evidence is absent.",
    parameters: {
      projectId: { type: "string" },
      path: { type: "string", required: true },
      hash: { type: "string" },
      revision: { type: "integer" },
      startLine: { type: "integer" },
      maxLines: { type: "integer" },
    },
    async execute(args, exec) {
      const project = await projectFor(service, args, exec);
      const source = await service.readArtifact(project.id, args.path, {
        hash: args.hash,
        revision: args.revision,
      });
      let excerpt;
      if (source.encoding === "base64")
        excerpt = {
          content: null,
          note: "This is a binary artifact. Open it in Research Studio; read the extracted text artifact for paper questions.",
          extractedTextArtifact:
            project.sources?.find((item) => item.artifact === source.path)
              ?.extraction?.artifact ?? null,
        };
      else {
        const startLine = args.startLine ?? 1,
          maxLines = args.maxLines ?? 250;
        if (
          !Number.isInteger(startLine) ||
          startLine < 1 ||
          !Number.isInteger(maxLines) ||
          maxLines < 1 ||
          maxLines > 2000
        )
          throw new Error(
            "startLine must be positive and maxLines must be 1..2000",
          );
        const lines = source.content.split("\n"),
          end = Math.min(lines.length, startLine - 1 + maxLines);
        const content = lines.slice(startLine - 1, end).join("\n");
        excerpt = {
          content: content.slice(0, 60_000),
          lineStart: startLine,
          lineEnd: end,
          totalLines: lines.length,
          truncated: content.length > 60_000 || end < lines.length,
          nextLine: end < lines.length ? end + 1 : null,
        };
      }
      return {
        result: {
          ...source,
          ...excerpt,
          projectId: project.id,
          projectRevision: project.revision,
          citation: `research:${source.path.split("/").map(encodeURIComponent).join("/")}?hash=${source.hash}`,
        },
      };
    },
  });
  register({
    name: "research_command",
    description:
      "Apply a revisioned, idempotent research command: start, pause, resume, cancel, source_import, record, experiment, audit or export. Start only on the human's execution request. Ask-only questions do not authorize runs. For authorized autonomous research, start with executionMode:autonomous and maxCellCorrections (0..5); routine stages, bounded corrections and final export then proceed without step-by-step human approval. Structured domain validation controls transitions.",
    parameters: {
      projectId: { type: "string" },
      command: { type: "json", required: true },
    },
    async execute(args, exec) {
      const project = await projectFor(service, args, exec, true);
      if (
        !args.command ||
        typeof args.command !== "object" ||
        Array.isArray(args.command)
      )
        throw new Error("command must be an object");
      if (args.command.action === "bind")
        throw new Error("Use Research Studio to bind a native session");
      return {
        result: withoutKeys(
          await service.command(project.id, {
            ...args.command,
            ownerSessionId: actor(exec, true),
          }),
        ),
      };
    },
  });
}
