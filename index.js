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
  executionBackend: z.union(["native", "conductor"]).default("native").description("Default for new runs: native = Normal; conductor = Conductor. Each run retains its selected execution transport."),
  workerReasoningEffort: z.string().default(""),
  reviewerReasoningEffort: z.string().default(""),
  workerProvider: z.string().default(""),
  workerModel: z.string().default(""),
  reviewerProvider: z.string().default(""),
  reviewerModel: z.string().default(""),
});
export function apply(ctx, config = {}) {
  const defaultCwd =
    ctx.get("workingDirectory")?.defaultDirectory ?? process.cwd();
  const root = path.resolve(defaultCwd, config.projectsDir ?? "research/");
  for (const role of ["worker", "reviewer"])
    if (!!config[`${role}Provider`] !== !!config[`${role}Model`])
      throw new Error(
        `Choose both ${role} provider and model, or leave both blank to use the native parent route (or Conductor role settings when selected)`,
      );
  const adapter = createDshAdapter(ctx, {
    executionBackend: config.executionBackend ?? "native",
    ...(config.workerModel
      ? {
          workerModel: {
            provider: config.workerProvider,
            model: config.workerModel,
            ...(config.workerReasoningEffort ? { reasoningEffort: config.workerReasoningEffort } : {}),
          },
        }
      : {}),
    ...(config.reviewerModel
      ? {
          reviewerModel: {
            provider: config.reviewerProvider,
            model: config.reviewerModel,
            ...(config.reviewerReasoningEffort ? { reasoningEffort: config.reviewerReasoningEffort } : {}),
          },
        }
      : {}),
  });
  let rawService,
    recoveryFailure,
    disposed = false,
    shutdown;
  let finishRecovery, failRecovery;
  let ready = new Promise((resolve, reject) => {
    finishRecovery = resolve;
    failRecovery = reject;
  });
  ready.catch(() => {});
  const service = {};
  for (const operation of ["list", "create", "load", "command", "readArtifact"])
    service[operation] = async (...args) => {
      if (disposed) throw recoveryFailure ?? new Error("Research service is disposed");
      // A Conductor reload can install a newer recovery epoch while callers wait.
      for (;;) {
        const epoch = ready;
        await epoch;
        if (epoch === ready) break;
      }
      if (disposed) throw recoveryFailure ?? new Error("Research service is disposed");
      return rawService[operation](...args);
    };
  const dispose = () =>
    (shutdown ??= (async () => {
      disposed = true;
      failRecovery(new Error("Research service disposed during recovery"));
      await rawService?.dispose();
      await adapter.dispose();
    })());
  service.dispose = dispose;
  // Native Research agent composition needs this handle to register its tools.
  // The handle is available internally, but operations cannot pass recovery.
  ctx.provide("researchStudio", { version: 1, service, adapter, root });
  ctx.effect(() => dispose);
  // Cordis publishes provided services only after this fiber activates. Recovery
  // must therefore run behind the public gate, not keep apply() awaiting itself.
  const startup = (async () => {
    try {
      rawService = await createResearchService({
        root,
        executionBackend: config.executionBackend ?? "native",
        dispatch: (request) => adapter.dispatchStage(request),
        onChange: (project) => {
          void adapter
            .syncProject(project)
            .catch((error) =>
              ctx.logger?.warn?.(
                `Research owner reservation: ${error.message}`,
              ),
            );
        },
      });
      if (disposed) {
        await rawService.dispose();
        throw new Error("Research service disposed during startup");
      }
      await adapter.restoreProjects(await rawService.list());
      finishRecovery();
    } catch (error) {
      // Cleanup is fail-closed, but its disposed state must not hide the
      // original startup cause (for example a still-owned store lock).
      recoveryFailure = error;
      failRecovery(error);
      await dispose();
      throw error;
    }
  })();
  startup.catch((error) =>
    ctx.logger?.warn?.(`Research startup recovery: ${error.message}`),
  );
  // Re-provisioning Conductor gates new public operations until reconciliation.
  // Native durable lease records still guard generic owner admission immediately.
  ctx.inject(["conductorResearch"], () => {
    const epoch = ready
      .catch(() => {})
      .then(async () => {
        if (disposed) throw recoveryFailure ?? new Error("Research service is disposed");
        await adapter.restoreProjects(await rawService.list());
      });
    ready = epoch;
    epoch.catch(() => {});
    return epoch;
  });
  ctx.inject(["webServer", "connection"], (scope) => {
    registerRoutes(scope, {
      connection: scope.connection,
      service,
      adapter,
      defaultCwd,
      capabilities: () => ({
        nativeChat: !!scope.get("sessionController"),
        executionBackend: config.executionBackend ?? "native",
        stageExecution: adapter.executionAvailable(),
        conductorBridge: scope.get("conductorResearch")?.version === 1,
        runner: process.platform === "linux" ? "posix" : "unavailable",
      }),
    });
  });
}
