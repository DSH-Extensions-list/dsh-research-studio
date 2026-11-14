## RC3 compatibility — 2026-11-14

Validation uses the published `@deepseek-ai/dsh-*` 0.2.2-rc.3 packages. The activation API now accepts parent, prompt, and agent options directly instead of a nested request.

# Verification record

Development qualification, 2026-11-03 (Asia/Kolkata). This record distinguishes actual local execution from scripted model transport and pending assembled acceptance.

## 0.3.3 / DSH 0.2.2-alpha.3 qualification

The 0.3.3 build targets only the exact published `@deepseek-ai/dsh-*` 0.2.2-alpha.3 packages and Cordis 4.0.6-alpha.2. Its dependency tree is local to this checkout; the former shared rc.2 node_modules symlink was replaced, without changing any installed profile or runtime.

The migration audit used upstream tag `dsh-v0.2.2-alpha.3`: API Session Controller client contracts/service/manager, host history projections, native subagent activation/spawn/child-agent/lifecycle, system prompt and tool registration. The outward client list still has `byId` and local `retainedBy`; full preset/cwd values moved outside summary rows into `projectionsBySession`. A selected cold session now requests passive `refreshProjections`, without retaining a new session/history generation. Host binding rejects `migration-required` hints and requires an exact `sequenced` result.

Red-green regressions initially failed because a summary-only preset selected the workbench and migration hints authorized binding. Both now pass. Existing native qualifications run on actual published alpha.3 packages, including native tool reads with hash-linked transcript citation, structured fresh-context spawn without Conductor, lifecycle carrier identity, external ordinary-child exclusion before/after observer installation, durable leases, cancellation/cleanup, and native/optional-Conductor transport selection. Model adapters in these tests are scripted; this establishes SDK integration, not live-provider or scientific quality.

Full validation and package hash are recorded in `docs/alpha3-qualification.md`. No installed profile, production service, credentials, or live-provider run was changed by this migration. The following sections are historical qualification records for earlier versions; their installed-state observations are not current runtime claims.

## Verified so far

- Research extension: `node --test tests/*.test.js` — **70 passed, zero failed**, including the production client and final ownership recovery changes. Includes real toy subset/full/ablation/audit commands, frozen input hashes, grid compatibility, bounded lifecycle, owned process cancellation/restart, failure correction, journal/revision/ownership, authenticated routes, historical citations, real native-loop transport and export download.
- Historical ZIP: independent Python `zipfile` opens the produced bundle and confirms exported historical bytes despite a newer current artifact.
- Conductor companion0.4.1 sourcecce4e36: `corepack pnpm@12.4.1 check`, full tests **202 passed /3 pre-existing skips**, and package prepack/build completed. Independent final review approved; ten bridge/runtime tests independently passed.
- An isolated DSH0.2.1-rc.2 profile loaded the native Research preset alongside existing modes. Authenticated project creation bound a genuine native Research session. A scripted adapter read actual saved evidence through native tools and retained a hash-linked answer in the native transcript. Unauthenticated Research API requests were rejected. This was the temporary host-only smoke package; production-client qualification remains separate.
- Domain review approved after five initial findings and a failed-cell recovery follow-up were fixed. Corrected retries preserve failed history and reuse successful cells.

## Pending final assembled acceptance

Production client review approved after native reveal ordering and missing experiment-file fixes; actual client-factory DOM suite3/3 passed independently. Native owner leases now persist through unload/reload, with actual DSH Session and generic dispatch rejection regression. Final packaged assembled-profile checks passed (details below). Graphical browser qualification, bounded live-provider route check, idle-gated live installation and installed mode/chat/workbench verification remain pending. These are not established by the scripted adapter or host-only smoke.

The live desktop still reported a running existing Conductor child at the latest idle check. No installed extension or existing session has been replaced or stopped. Only the disposable qualification host was stopped to update its packages.

## Interpretation

Scripted native-loop tests use real DSH lifecycle APIs with deterministic responses. They prove transport, registration, event/tool handling and ownership; they do not establish scientific reasoning quality. Local toy metrics are deliberately synthetic and are never production example data. Actual route/usage observations remain distinct from assigned models; unavailable dollar costs are not invented.

The explicit bwrap fixture proves local isolation mechanics for declared inputs and actual audit reruns. It does not establish that arbitrary generated research is valid or that supervised runs are isolated. Paper-reported cost, success rate and quality are not measured outcomes of this DeepSeek adaptation.

No public release has been published. Browser file-URL access to the exploratory mock was denied by policy and has not been bypassed. Any final browser limitation must remain disclosed.


## Final packaged host acceptance

At2026-11-02T19:40:11Z (2026-11-03Asia/Kolkata), the disposable Research qualification profile ran the actual production0.1.0 extension and companion0.4.1. Native Research session creation followed by API binding passed against the actual rc.2 projection interface. The real native loop read research_status and research_source, completed both tool activities, retained a two-message conversation with a source hash citation, and left the scientific run count at zero. Authenticated ZIP download returned200; unauthenticated API returned401. The web boot graph advertises the production client. This is assembled host/protocol qualification with a scripted adapter, not a rendered-browser or live-provider result.

This assembled check exposed and fixed one legacy compatibility path: when saved Conductor configuration leaves chatMode empty, Research is still excluded from generic planning guards. An actual native-loop regression covers this default along with the other presets. The existing admission-race test now starts generic discovery in Conductor and switches to Research while discovery is pending, matching supported mode ownership.

The final packages contain no credentials, node_modules, workflow reports or private host logs. The previous Conductor0.4.0 rollback archive was compared byte for byte with the installed package. Live installation remains deferred while one existing Conductor child is running; no existing user worker has been interrupted.


## Continued assembled stage and cold-start acceptance

The cold host now restores saved cancelled runs with actual native Research-agent composition. Public project operations wait behind recovery readiness; the service handle can activate without a dependency cycle. Native dependency access is declared explicitly. The regression also verifies disposal during an uncancellable owner lookup and prevents late admission.

At2026-11-02T20:06Z, the assembled native worker path completed a protocol, then submitted a deliberately false limitation excerpt. The controller rejected that excerpt as INVALID_PACKET before any scientific experiment, preserving the native child ID, exact assigned/observed fixture route and reported usage. Explicit cancellation succeeded. This is a scripted evidence-rejection/transport check, not a scientific success or a live-model result.

All static stage packet schemas and the actual dynamic failed-cell correction schema now pass DSH's enforced JSON-schema vocabulary. Model-side annotations describe unsupported bounds; the authoritative host still rejects more than1000experimentcells and non-string environment values, and enforces exactly one failed-cell replacement. Regression checks exercise each boundary.

The packaged host chat/source/download checks were repeated at2026-11-02T20:06:59Z after these changes and passed. Rendered-browser, live-provider and live installed-profile acceptance remain pending. Existing live Conductor work remained active at the subsequent check.

## Complete assembled native toy workflow and reload qualification

A separate fresh DSH profile completed twelve controller stages with seventeen actual native Conductor children and seven real bwrap jobs. A threshold classifier/evaluator computed baseline subset/full accuracy0.75/0.75, candidate1.0/1.0, ablation0.625 and reproduction1.0 from frozen synthetic data. Executable specification checks confirmed the declared input set and read-only evaluator/data mounts. Four current audit reports passed for this controlled synthetic protocol; export/download succeeded and an independent ZIP reader verified CRC plus all48manifest file hashes. The root independently reverified all seven on-disk receipts and recomputed all six accuracy results from frozen inputs. The disposable full-workflow server was stopped and its port closed.

Model decisions, novelty, reference objects and review scores were scripted. The final bibliography was empty, so its audit verifies no external references. Fixture usage was unavailable and remains reported incomplete. This proves the assembled mechanics, not real model research quality, novelty, generalization or venue acceptance. Installed index/client hashes match the implementation under qualification.

The supported plugin-manager path was also exercised separately with the original disposable profile: Research Studio and Conductor were each removed/reinstalled while idle, project identities were preserved, both native presets returned healthy, public operations passed reconciliation, and a native protocol/source-rejection stage ran after Conductor reload. The server served the updated inline-raster client. The actual-factory DOM suite passed independently; rendered-browser acceptance remains gated on owner sign-in.

A raw CLI install in the separate test profile initially auto-installed duplicate native SDK peers and failed before any child request. Matching the plugin manager's host-owned SDK peer setting (`autoInstallPeers:false`) resolved that test-environment mismatch without a production patch.


## Research workbench refinement — 0.1.1, 3 November 2026

This section supersedes earlier pending rendered-browser statements for the isolated qualification profile. The production native client was refined around the public PolarisGo demonstration's project/evidence rail, continuous report and persistent assistant layout. It consumes the running DSH host's theme variables rather than introducing a separate palette. The host base and workbench base both resolve to rgb(21,21,23) in the tested dark theme; citation links resolve to the host link color rgb(122,170,255).

The complete package check passes: 70 tests, zero failures or skips. Actual-factory coverage includes readable structured records, experiment metrics, distinct historical versions/runs, citation source identity and chat context, responsive evidence/report navigation, and New project opening its visible form. New review regressions were observed failing before their fixes and then passed.

The isolated DSH plugin manager reloaded 0.1.1 while idle and preserved all eight saved project IDs. Installed client bytes match source, and the web boot graph serves the updated client. The separate user desktop and Conductor worker were not modified.

Browser verification inspected 1440px desktop, the normal 1020px laptop viewport, and a 390px mobile viewport. No page or inspected pane overflow was observed at those widths. Evidence selection opens the independent source preview beside the desktop conversation; mobile Report/Evidence/Assistant routes remain available. New project immediately reveals its form on mobile. The assistant's range control responds to keyboard arrows and resizes the desktop dock. Reduced-motion emulation makes button transition duration 0s; the emulation and viewport overrides were reset afterward. Actual source version/revision/line remain visible in previews.

These checks establish local presentation and interaction behavior, not private PolarisGo product equivalence, a pixel-identical copy, general accessibility compliance, or real-provider scientific quality. The visible saved transcript is explicitly labeled scripted qualification data. Populated experiment metric presentation is covered by DOM tests; the inspected local projects do not contain a completed scientific result.

Screenshots and installation evidence: /mnt/kingston/Improving Deepseek/outputs/ui-redesign-research/.


## Autonomous paper workflow and rounded UI — 0.2.0

The full package check passes 100 tests with zero failures/skips. Focused coverage includes bounded automatic correction with preserved successful cells, automatic export, per-run policy overrides, incremental independently reviewed seeds and restart persistence, distinct novelty references, non-regressing metric comparisons, revised rebuttal metadata, explicit ablation decisions, selected frozen code, reproduction after live cwd edits, and safe conference PDF rendering with equations/tables/registered figures. Conductor 0.4.2 passes type/build checks and 203 tests with three pre-existing skips; real native-loop checks prove explicit approval:never for writable Research children and read-only Research critics while retaining the allowlist.

The complete cold native qualification passed with 21 actual child activations, seven real bwrap synthetic jobs, four current synthetic audits, a selected-code manifest, PDF output and automatic export. Independent verification checked archive CRC and all 54 file hashes/lengths, selected code and the PDF draft label/title. All model judgments were deterministic fixtures, not evidence of real model research quality. Two earlier attempts stopped before experiments because the disposable profile's stale autoInstallPeers:true lock selected a separate SDK Session class. Regenerating only that stopped profile with host-owned peers resolved it; the review profile already has autoInstallPeers:false.

The rounded workbench is installed at the isolated review host on port40251 with all eight project IDs preserved. Browser checks confirm 16px pane radii, 12px source/composer radii, 8px control radii, inherited DSH colors, no horizontal overflow at 1020px and 390px, and an Autonomous start option. No scientific work was started in that review host and the separate user desktop was not changed.

Current source-grounded mapping and evidence are at /mnt/kingston/Improving Deepseek/outputs/ui-redesign-research/paper-autonomy-audit.md and the full-native qualification JSON files. This is a bounded DeepSeek adaptation of the paper's workflow, not a measured reproduction of its proprietary-model scientific results.


## Evidence desk C production install — 3 November 2026

Research Studio 0.3.0 is installed in the actual DSH host at http://127.0.0.1:40251/. The immutable archive is `outputs/packages/dsh-research-studio-0.3.0-963dba503bc9.tgz` (SHA-256 `963dba503bc9689b2339d0244388f84c3e3f660398a5f8f7cdf9dcd73bf90b93`). The installed client SHA-256 is `1cdcbda3429d9acb9a45d3f63596be0e8f887c9f070039a5bbf002750f70cf1f`. Served browser assets were independently checked for the actual explorer, stage and paper-panel components.

- Full package check: 107 tests passed, no failures/skips. After final visual adjustments, all 10 focused client/explorer/panel tests passed again. Review caught and regression-tested historical source/run context, successful-send context clearing, attachment removal without submitting, uncertain retry identity, and document tab run identity.
- Native plugin-manager replacement ran only after all 12 native sessions and every research project were idle. The host was not restarted, no worker cancellation command was issued, Conductor's entry hash stayed unchanged, and all eight project IDs/revisions/statuses/stages/run records/file counts were preserved. A rollback copy of the previous package/profile was saved under `outputs/production-c/backup`.
- Browser verified all 10 panels against actual saved project data. Registered source reads display the exact hash/revision/line, source links open the evidence document, and the native assistant persisted a new question with the original source/stage context after a different workflow step was selected. Actual research_status and research_source tool activities completed, and the assistant returned a source citation. The project remained ready at revision 2 with zero runs: asking and selection did not start research.
- Checked the real 390px narrow layout (390px document width) and functional Evidence/Assistant routes; restored viewport override. Run controls shortcut opens the existing start/pause/cancel/resume/import/recovery paths. No research was started just for display.

The running host retains its existing scripted qualification model adapter. This verifies real native transport, saved artifacts, backend context and UI wiring, not external-model reasoning or a new scientific run. No example projects or canned answers are embedded in the production client. Model routing, Conductor policy and research execution behavior were not changed.

Evidence: `outputs/production-c/{installed,served,native-chat,browser,final-state}.json`, `check.log`, `installed-record.png`, `installed-source-chat.png`.
