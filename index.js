/** Additive native Research mode and shared workbench service. */
import path from "node:path";
import z from "@deepseek-ai/schemastery";
import { createResearchService } from "./src/service.js";
import { createDshAdapter } from "./src/dsh-adapter.js";
import { registerRoutes } from "./src/routes.js";
export const name = "research-studio";
export const inject = ["tools", "agents"];
export const Config = z.object({
  projectsDir: z.string().default("research/"),
  workerProvider: z.string().default(""),
  workerModel: z.string().default(""),
  reviewerProvider: z.string().default(""),
  reviewerModel: z.string().default(""),
});
export async function apply(ctx, config = {}) {
  const defaultCwd =
    ctx.get("workingDirectory")?.defaultDirectory ?? process.cwd();
  const root = path.resolve(defaultCwd, config.projectsDir ?? "research/");
  for (const role of ["worker", "reviewer"])
    if (!!config[`${role}Provider`] !== !!config[`${role}Model`])
      throw new Error(
        `Choose both ${role} provider and model, or leave both blank to use Conductor settings`,
      );
  const adapter = createDshAdapter(ctx, {
    ...(config.workerModel
      ? {
          workerModel: {
            provider: config.workerProvider,
            model: config.workerModel,
            reasoningEffort: "max",
          },
        }
      : {}),
    ...(config.reviewerModel
      ? {
          reviewerModel: {
            provider: config.reviewerProvider,
            model: config.reviewerModel,
            reasoningEffort: "medium",
          },
        }
      : {}),
  });
  const service = await createResearchService({
    root,
    dispatch: (request) => adapter.dispatchStage(request),
    onChange: (project) => {
      void adapter
        .syncProject(project)
        .catch((error) =>
          ctx.logger?.warn?.(`Research owner reservation: ${error.message}`),
        );
    },
  });
  try {
    if (ctx.get("conductorResearch"))
      await adapter.restoreProjects(await service.list());
  } catch (error) {
    await service.dispose();
    await adapter.dispose();
    throw error;
  }
  // Conductor may be reloaded while the project store stays mounted. Durable
  // native owner records guard generic admission even during this restoration.
  ctx.inject(["conductorResearch"], async () => {
    await adapter.restoreProjects(await service.list());
  });
  ctx.provide("researchStudio", { version: 1, service, adapter, root });
  ctx.effect(() => async () => {
    await service.dispose();
    await adapter.dispose();
  });
  ctx.inject(["webServer", "connection"], (scope) => {
    registerRoutes(scope, {
      connection: scope.connection,
      service,
      adapter,
      defaultCwd,
      capabilities: () => ({
        nativeChat: !!scope.get("sessionController"),
        conductorBridge: scope.get("conductorResearch")?.version === 1,
        runner: process.platform === "linux" ? "posix" : "unavailable",
      }),
    });
  });
}
