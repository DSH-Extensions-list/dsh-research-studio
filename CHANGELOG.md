## 0.3.4

- Target DeepSeek Harness 0.2.2-rc.3 and matching Cordis 4.1.0 / Schemastery 3.19.0 dependencies.
- Pass subagent activation fields directly through the RC3 API so background and research workers start correctly.
- Update real runtime fixtures to exercise the RC3 activation contract.

## 0.3.3

- Preserve the original startup recovery error after fail-closed cleanup, including `STORE_LOCKED`, so API callers see the actionable root cause instead of a generic disposed-service error.
- Add a real mounted-host regression proving repeated error propagation and continued operation of the original store owner. Live-owner lock exclusion remains unchanged.

## 0.3.2

- Qualify against the exact published DSH 0.2.2-alpha.3 SDK and its Cordis 4.0.6-alpha.2 peer; restrict advertised support to the verified prerelease.
- Read Research preset/cwd from full client projections, passively refresh a selected cold session, and preserve navigation/disposal fences while asynchronous projection values arrive.
- Require sequenced host projections for binding; migration cache hints cannot authorize a Research session.
- Preserve Normal native execution by default, optional Conductor bridge v1 with shared stage permits, citation links, and ask-only chats without automatic experiments.

## 0.3.1

- Clarify that structured packet evidence arrays contain raw registered artifact paths, keeping rich citations in prose and preserving strict evidence validation.

- Respect native scoped subagent lifecycle identities and refuse admission alongside existing ordinary external children, including work predating the Research observer.
- Preserve authorized writable-stage permission parity with Conductor while keeping critics restricted.

- Default Research execution to Normal native fresh-context workers; Conductor is an explicit optional transport selected before each run.
- Preserve selected transport per run, role overrides/reasoning, observed route and actual usage, restricted critics, durable ownership and abort cleanup.
- Share Conductor owner reservations/provider admission when available and support native-only durable restoration and BharatCode serialization.

# Changelog

## 0.3.0

- Implement the selected Evidence desk C in the native DSH client with reusable React components and host theme tokens.
- Add the full project folder tree, optional stage grouping, filtering, real byte counts, historical versions and file attachments.
- Add selectable connected workflow records and real Literature, Ablations and Reviews panels; preserve existing ideas, experiment, manuscript, audit and export data.
- Keep file/run/hash identity on document tabs and chat attachments. Preserve drafted and uncertain-send context across navigation; never execute research on selection.
- Add responsive container-aware workspace routes and a persistent Run controls shortcut. Preserve native chat streaming, tool receipts, stop, import, retry and export.

## 0.2.0

- Use native DSH corner radii for rounded workspace panes, source previews, controls and conversation surfaces.
- Add autonomous run behavior with bounded persisted failed-cell correction and automatic final exports; retain manual recovery for saved legacy policies and an explicit manual option.
- Add independent limitation and novelty critiques, regression-aware comparisons and revised manuscript claim validation.
- Preserve selected declared code in verified snapshots and reproduce from frozen inputs without overwriting the working directory.

## 0.1.1

- Refine the Research Studio workbench around PolarisGo's demonstrated evidence/report/assistant layout.
- Inherit DeepSeek Harness theme tokens, compact the report hierarchy, and keep source identities and native chat available together.
- Improve record presentation and narrow-screen access without changing research execution or model routing.

## 0.1.0

- Add native Research preset and project-bound Research Studio workbench with shared native conversation.
- Persist versioned research projects, bounded ScientistTwo adaptation, execution receipts, critiques, method lineage, manuscript/review and four integrity dimensions.
- Reuse Conductor's native worker admission and route policies through companion bridgev1.
- Add explicit pause/cancel/recovery and immutable source citations; download historical evidence exports as ZIP.
- Target Linux DSH0.2.1-rc.2; full isolated integrity requires the explicit bwrap execution profile. Scientific quality remains independently unmeasured.
