# Real Research Routing Implementation Plan

> **For agentic workers:** Use superpowers:subagent-driven-development for implementation and independent review.

**Goal:** Replace the fixture routes on 40251 with real configured models, and run Research natively without requiring Conductor.

**Architecture:** Native DSH fresh-context subagents execute structured Research stages by default; an explicit executionBackend setting selects Conductor. Preserve autonomous bounded scientific orchestration in the service. Resolve worker/reviewer model pairs from Research overrides or the native parent's configured route. Existing Conductor remains an optional transport with its shared admission policy.

**Constraints:** Preserve all running workers. Never restart the desktop or 40251 host. Only hot-reload idle Research and necessary isolated profile config. No Astra or Qwen 27B; DeepSeek Flash uses max reasoning. Read-only critics retain enforced tool restrictions, depth one, no human approval. Keep project evidence, native transcripts, cleanup and cancellation semantics. Credentials stay local and never appear in logs or reports.

### Task 1: Optional native execution transport

Files: index.js, src/dsh-adapter.js, new src/native-execution.js, tests, README/CHANGELOG.
- [ ] Add regression tests proving native structured stage completion with no Conductor, override/default routing, restricted critics, abort cleanup, concurrent owner refusal and persistence/reconciliation, explicit Conductor absence failure.
- [ ] Implement executionBackend native/conductor (default native). Use real ctx.subagents.startActivation and SDK identity owned by the host. Validate fresh context/structured output/depth capabilities. Preserve real assigned/observed model and usage, no fixture/fake fallback.
- [ ] Resolve roles via explicit provider/model config or parent native route. Permit explicit reasoning fields, force BharatCode Flash max, reject banned models. Make optional leases work without Conductor, and reserve with Conductor when present to prevent ordinary-task conflicts.
- [ ] Update capabilities/UI if existing gating assumes Conductor required; do not redesign.
- [ ] Run complete check and commit. Report exact tests and remaining concerns.

### Task 2: Real profile activation and verification

- [ ] Discover actual desktop native/provider/Conductor settings without printing secrets. Copy only needed provider configuration/credential references into the isolated host using supported native APIs and scoped config changes.
- [ ] Back up and check idle state before mutation. Install reviewed Research release and replace fixture routes without restarting hosts or interrupting workers.
- [ ] Verify real chat and at least one structured research stage using native execution. Verify explicit Conductor transport independently where possible. Preserve existing projects and inspect final worker state.
- [ ] Save redacted verification evidence and explain measured limits.
