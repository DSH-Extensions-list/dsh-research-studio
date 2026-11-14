# Research Studio 0.3.3: alpha.3 qualification

Qualified 2026-11-03 against upstream tag `dsh-v0.2.2-alpha.3` and exact published SDK packages. Node.js 22.19 or newer is required. Supported DSH engine and SDK peer versions are pinned to `0.2.2-alpha.3`; Cordis uses the upstream `~4.0.6-alpha.2` peer.

## Changes and evidence

- Client selection reads full `list.projectionsBySession[id].values` rather than summary-row `projectionValues`. A selected cold session requests `sessions.refreshProjections(id)`. It creates no extra Session retention or history ownership, and existing navigation/disposal generations fence deferred panel selection.
- Host binding requires a `kind: sequenced` Research projection baseline. `migration-required` cache hints cannot authorize binding; migrate/open the session through the host first.
- Both migration regressions were run before implementation and failed on the old behavior. They then passed on the migrated implementation. Existing fixtures were updated to the actual full-projection and sequenced-response contracts.
- No native spawn API rewrite was needed. Exact alpha.3 qualification exercises `startActivation`, caller delivery, fresh context, structured output, inherited/explicit model routes, restricted critics, scoped lifecycle carrier identity, external ordinary work exclusion, durable ownership, admission serialization, cancellation, and cleanup.
- The real native agent-loop test mounts Research tools and prompt guidance, reads an actual saved artifact, preserves its hash-linked citation in the durable transcript, and does not start scientific computation from an ordinary question.
- Normal remains the default native execution transport. Explicit Conductor execution uses `conductorResearch` bridge v1. When Conductor is installed, Normal requires its `acquireStagePermit(model, signal)` API and shares reserve/release ownership. Historical run transport selection remains durable.

## Executed checks

- `npm install --ignore-scripts --no-audit --no-fund`: succeeded without forced/legacy peer resolution; checkout-local dependencies replaced the old shared symlink.
- `npm ls --depth=0`: exact DSH alpha.3 packages and Cordis 4.0.6-alpha.2, no invalid peers.
- Focused client/adapter/native-runtime/native-loop suite: **38 passed, 0 failed**.
- `npm run check`: client build, JavaScript syntax checks, and full suite: **125 passed, 0 failed, 0 skipped**.
- `git diff --check`: clean.

The initial full suite exposed three fixture/error-wording failures during migration; fixtures and the explicit migration message were corrected before the final successful full check. No failure is excluded from the final count.

The distributable is `dsh-research-studio-0.3.3.tgz`; its SHA-256 is saved alongside the artifact. Tests use actual native alpha.3 APIs with scripted model adapters. They do not establish live-provider quality, scientific quality, rendered full-host browser acceptance, or installed production runtime state. No installed profile, credentials, production process, or launched live-provider experiment was changed for this qualification. Historical records in VERIFICATION.md remain labelled separately.

## 0.3.3 assembled-host diagnostic follow-up

Read-only reproduction on the staged alpha.3 assembled host returned `Research service is disposed`. Its recorded startup warning identified the actual cause: `Research store already has an active owner`. The staged home contained a copied lock belonging to the original live qualification host. Refusing that lock is correct. Startup cleanup had overwritten the observable cause with a disposed-state error.

The fix preserves the original recovery failure for subsequent public service operations while leaving cleanup and live-owner lock exclusion unchanged. A real Cordis mounted-host regression was observed failing on the generic disposed error, then passing on the original `STORE_LOCKED` code/message; the test also verifies that the original store owner remains usable. Four focused startup/recovery tests passed. The final full check includes 125 tests. No staged or production host restart, lock removal, profile replacement, or experiment was performed by this follow-up; the parent migration task owns staged-host recovery and assembled requalification.
