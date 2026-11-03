import { registerResearchTools } from "./tools.js";
import { RESEARCH_GUIDANCE } from "./guidance.js";
export const name = "research-studio-agent";
export const inject = ["tools", "systemPrompt", "researchStudio"];
export function apply(ctx) {
  registerResearchTools(ctx, ctx.researchStudio.service);
  ctx.systemPrompt.section({
    name: "research-studio",
    order: 145,
    text: RESEARCH_GUIDANCE,
  });
  ctx.tools.guard((exec) =>
    [
      "subagent",
      "subagent_fork",
      "workflow",
      "send_message",
      "interrupt_agent",
      "conductor_dispatch",
    ].includes(exec.name)
      ? "Research Studio owns bounded stage execution through the selected Normal or Conductor transport. Use research_command for an authorized research run; do not bypass its stage controller."
      : undefined,
  );
}
