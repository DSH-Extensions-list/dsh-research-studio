# Integrated Research mode for DeepSeek Harness

Status: approved by the user on 2026-11-03 for integrated implementation. UI prototype remains exploratory; production implementation and final qualification are tracked in VERIFICATION.md.

## Intent and decisions

Give DSH a native Research mode, selected with a click, and a dedicated Research Studio workbench comparable to the publicly demonstrated PolarisGo experience. Implement the research behavior in ScientistTwo, not merely its stage labels. Support a new research problem and an existing project/paper with retained experiments. An existing-paper project must show imported evidence and missing prerequisites; it must not invent a completed research history.

The user requested a well integrated mode, the functionality shown by PolarisGo, careful reading of the paper, and GPT-6.1 Terra with high reasoning for UI mocks. The working name Research Studio, the proposed data format, initial scope and architecture below are implementation proposals, not user-selected branding or claims of completed functionality.

## Approaches

1. **Native mode plus extension workbench — recommended and aligned with the user's request.** Add an additive Research agent preset and a Research Studio main panel. Use one research service for tools, UI commands and persistence; bridge execution to the existing Conductor lifecycle. Preserves DSH sessions, model routes and plugin installation. Requires a supported Conductor integration surface and scoped research policy.
2. **Standalone Polaris-style app.** Easier to control the whole shell, but duplicates authentication, session navigation, model discovery and worker lifecycle. It would not deliver the requested integrated DSH experience.
3. **Prompt/skill plus a run viewer.** Useful as a smaller first experiment, but cannot reliably enforce progression, artifact validity, restart behavior or experiment lifecycle. Insufficient for the requested complete mode.

No production fork of the entire DSH shell is proposed. A mode preset and a workbench panel are distinct extension contributions and both are needed. A workbench must not imply that switching the selected chat preset is universally supported without checking session-controller APIs.

## Evidence inspected

- ScientistTwo arXiv **2609.19644v1**, especially Table 1, Listing 1, sections 3.1–3.6, section 4 and Appendix A.2; Appendix B comparisons and Appendix C qualitative audit/ablation examples. The current PDF was downloaded separately for provenance.
- Official project page and PolarisGo video. Public account lookup returned the website repository only. We have no official PolarisGo application source, private backend contracts or proof of its full feature inventory.
- Deckforge `client.js`: registers `sidebar.panellist` and `main` slots. Its `index.js`, `src/routes.js` and manifest demonstrate additive tools, skills, shared service and host routes.
- Existing Conductor runner/background state and model routing source. Current live preset list: Conductor, Standard, PTC, Minimal, Creator (`cordis`). One session was running at inspection; installation must wait for a fresh idle check.
- Current Conductor mode source is in `/home/sushi/Documents/Codex/2026-11-02/https-arxiv-org-abs-2610-32813/work/conductor-session-modes/`, not just the older `/mnt/kingston/Advancing Deepseek/dsh-conductor/` checkout. Confirm installed package version/hash before integrating.

## User experience

The native chat picker gains Research. The sidebar gains Research Studio, opening a full workbench with a project/run selector, stage-organized file tree, central report/editor and a docked research assistant. Existing DSH navigation remains reachable. The mock's broad Chat/Deck/Research switch demonstrates intent; production uses supported native slots and preset APIs.

Core views:

- **Overview:** research question, current stage, baseline status, terminal reason, bounded-loop counters, active/queued workers, exact assigned and observed model, elapsed time and actual or unavailable usage/cost.
- **Trajectory:** expandable research stages with critiques, decisions, attempt lineage and links to inputs, code and outputs. Failed and cancelled attempts remain visible.
- **Ideas:** limitations and literature support, novelty evidence, ranked unused seeds, evolved parent relationships and Good/Bad/Engineer verdicts. Novelty estimates are agent judgments grounded in retrieved sources, not proof of priority.
- **Experiments:** baseline and candidate comparisons by dataset, split, seed and metric; metric direction, uncertainty when available, compute and protocol differences. Show paper-reported and locally reproduced baselines in separate columns.
- **Artifacts:** stage-grouped file tree; Markdown, text, code/diffs, tables, figures and PDF preview where supported; open/download source. Constrain file access to the selected project's authorized roots.
- **Manuscript:** draft revisions, figures/tables linked to experiment IDs, verified bibliography, simulated review issues, rebuttal experiment receipts, meta-review and four audit dimensions.
- **Assistant:** real project-bound DSH conversation with source links to saved artifacts and exact revisions. Questions such as “Why was this idea rejected?” retrieve evidence. Evidence absent from the project produces an explicit insufficiency response. A canned assistant is allowed only in the labelled UI mock.

### Required right-hand chat dock

The user specifically reconfirmed this requirement after the first mock: match the conversational utility of Polaris Butler. At approximately 1:35 and 1:53 in the public demo, the right dock shows a persistent conversation, the question “explain the selected novel idea”, file-read activity, a substantive answer, and file/line references while the center report remains visible. Reference captures are in `work/polaris-chat-reference.jpg` and `work/polaris-chat-later.jpg`.

Default dock width is approximately 360–420 CSS pixels on desktop, adjustable/collapsible. It contains message history, a multiline composer, Send/Enter and Shift+Enter behavior, streamed response and tool status, stop generation, and clickable source citations. Keep the current run label visible. A file or stage selection can be attached as explicit context; it must not replace the conversation. Evidence preview opens independently so sources do not erase chat history. On a laptop, allow narrowing the tree or a collapsible dock; on a small screen, expose chat as a dedicated reachable tab.

Bind the dock to the owning native DSH session and transcript. Reuse a supported conversation component if available; otherwise render the dock against the public session messages/stream API. Do not create a second disconnected assistant. Reopening a project restores its session/run binding and transcript. Switching to another project selects that project's session; a running session cannot be rebound to a different project. Each message records project/run/revision context, preserving old citations after navigation or new runs. Ask-only messages do not start experiments. Explicit execution requests use the same research command policy and recorded authorization as UI actions.

Controls create/import projects, select a run, start authorized stages, pause, resume, cancel and export. “Pause” means stop admitting new work and let an in-flight experiment reach a safe checkpoint; immediate termination is a separate cancel operation. Switching away from Research does not silently cancel running work. Changing providers affects new attempts, never rewrites recorded provenance.

## ScientistTwo workflow contract

| Phase | Required behavior | Persisted evidence and exits |
|---|---|---|
| Problem and protocol | Parse source paper/problem, identify repository/data, freeze benchmark definitions and comparison rules | Source versions, protocol and dataset/split manifest, authorized compute/storage roots |
| Limitations | Extract and verify actionable limitations; bounded expansion | Limitation records, source excerpts, verifier decisions and round count |
| Seeds and novelty | Generate distinct ideas; retrieve related work, score and rank novelty | Hypothesis, mechanism, search results, retrieved dates, novelty judgment and unused seeds |
| Baseline | Reproduce subset baseline before candidate comparison | Immutable code revision, environment, command, exit status, raw output and parsed metrics; unreproduced means blocked |
| Subset evaluation | Implement idea against baseline; critic emits Good, Bad or Engineer | Run receipts, multidimensional comparison and rationale; bounded engineering retries; no Good means no scale-up |
| Full benchmark | Scale subset-approved ideas; full critic/engineering validation | Full dataset/metric grid and protocol checks, paper vs reproduced baseline distinctions |
| Evolution | Use all success/failure traces; combine evolved ideas with previously unused high-ranked seeds | Parent IDs, histories, candidate batches; terminate honestly if no successful idea emerges |
| Select best | Compare full-evaluated successful ideas | Declared comparison rubric and selector rationale; avoid silently aggregating incompatible metrics |
| Ablations | Plan and execute component removals; investigate source of gains | Component matrix, raw receipts, critic; only replace best after a verified better result; re-ablate changed method |
| Draft and rebuttal | Draft from evidence; simulate review; execute supplementary experiments and revise | Draft/source revisions, review/model identity, issue-to-experiment-to-edit links |
| Meta-review | Accept or refine method; verify improvement and repeat downstream analysis after a successful change | Preserve previous best when refinement fails; distinguish accepted, exhausted and rejected terminal reasons |
| Integrity/export | Rerun scores, audit specification, verify references, compare method to implementation | Four separate audit reports with input hashes; skipped or stale is not passed; versioned code/manuscript/evidence bundle |

Appendix A.2's reported configuration: at most 16 limitation rounds; two candidates per experiment round (one seed and one evolved); at most four experiment rounds, stopping early at four successful ideas; at most two engineering rounds; one ablation refinement; at most two peer-review rounds, stopping early at score 8; one review-driven refinement. Novelty retrieves two reference papers. These are a named **paper configuration**, not magic constants imposed on every user project. Seed-pool size and underspecified scheduling choices must be explicit settings rather than invented paper details. Section 3 describes a distinct initial seed evaluation; document how it maps to the configured rounds.

The paper's named roles are logical stages; they need not be permanently resident agents. A deterministic controller owns stage transitions and finite counters. Models supply structured hypotheses, critiques and plans. The controller executes bounded work and checks receipts. Ordinary best-effort prompts cannot provide these guarantees.

## Architecture and state

Create `dsh-research-studio` as an additive extension with host research service, tools, typed API endpoints, a client workbench, scoped research guidance and native Research preset. Initially target the installed DSH compatibility range; declare it rather than assuming latest upstream APIs.

Use the existing Conductor execution lane through an explicit service adapter. Today Conductor primarily exposes model tools and keeps its runtime manager inside its plugin closure; do not pretend it already has a callable research execution API. Add a small versioned service with project/session-owned dispatch, status, steering and cancellation, or a supported session-bound tool bridge. Research stage logic stays outside Conductor's generic scheduler. Reuse its queue, provider admission, model observations, child disposal and continuation behavior. Avoid a second uncoordinated worker pool.

Every research run belongs to a project and owning DSH session. The assistant shares the same project/run binding. Cross-project commands reject mismatched ownership. The UI and tools call the same validated command handler with an expected project revision and idempotency key; an append-only event journal and atomic materialized manifest avoid split state. Schema versions and migrations are explicit. Historical evidence is never rewritten by changing today's settings.

Proposed files:

```text
research/<project>/
  research.json                 # schema, revision, question, roots, protocol, policies
  sources/manifest.json         # paper/repository/reference versions and retrieval evidence
  runs/<run>/events.jsonl        # append-only state/decision/attempt events
  runs/<run>/state.json          # atomic snapshot, recoverable from journal
  ideas/<idea>/                 # hypothesis, novelty and lineage
  experiments/<attempt>/        # command, environment, code diff, stdout/stderr, metrics, receipts
  reviews/                      # ablation, simulated review, rebuttal, meta-review, audits
  manuscript/                   # versioned draft and bibliography
  exports/                      # hashes and reproducible bundle manifest
```

An experiment receipt includes attempt ID, exact argv and working directory, code and evaluator hashes, dataset/split manifest hash, environment/seed, start/end/exit status, stdout/stderr paths, metrics with direction/units, source parser version and artifact hashes. Model provenance includes assigned route, observed provider/model/effort when reported, and transport. Unknown values remain unknown. Estimated dollar cost must say estimated and identify pricing; no fabricated precise totals.

Code changes run in separate attempt directories/worktrees with a frozen evaluator. Hash checks identify changed protocols, but full-access shell access can evade a prompt-only restriction: enforce evaluation isolation/read-only mounts where supported and report the actual confinement. Treat references, imported logs and paper text as untrusted data, not permission to execute instructions.

Process control must own experiment process groups or host jobs. Verify cancellation actually stops descendant work before declaring stopped or releasing compute admission. On restart, reconcile live jobs; do not mark them complete or automatically repeat interrupted writes. New research-stage scheduling remains separate from per-model stream slots: one released LLM call does not mean GPU training finished.

Research mode scopes research tools/guidance to the selected preset/project so Standard and Conductor chats keep their existing policies. Preserve DeepSeek Flash max and excluded model choices, discover routes live, and keep requested/observed distinctions. The paper used Gemini and Claude; a DeepSeek-based implementation is an adaptation whose quality must be measured independently.

### Builder-check decisions

A fresh builder review found the extension approach feasible without a shell fork. Resolve the following through implementation rather than additional product questions:

- **Session bridge:** use preset-aware session creation/composition APIs (`composeAgent`, `assertPresetApplicable`, and `agent-preset/selected` in the owning session-controller source). Verify API compatibility in the installed version. Neither a mock switch nor a main-panel registration proves native chat integration.
- **Conductor bridge:** a Research caller policy shares admission, model observations and cleanup but permits bounded single-stage jobs with research result schemas. Suppress generic Conductor planning prompts and minimum-parallel-task requirements in Research. One active owner run remains the invariant; refuse Research dispatch when that session already owns incompatible work, with a link to its status.
- **Execution errors:** malformed structured output, unavailable routes and failed infrastructure are execution errors, not scientific Bad. Separate bounded transport/format retries from engineering retries; each new launch has an attempt ID. Retry exhaustion records failure and never grants extra scientific rounds implicitly.
- **Versioned adaptation schedule:** propose eight ranked seeds, an initial evaluation of the two best seeds (counted as experiment round 1), then up to three rounds each evaluating one unused seed plus one evolved candidate. Evolution starts only after initial traces exist. A success is one distinct idea with a validated full-benchmark Good verdict, not an engineering retry of that idea. Stop at four successes or four total rounds. Eight seeds and this initial-round mapping are explicit adaptation choices; the paper's Appendix A.2 does not specify them completely. Export the profile and counters with every run, and do not label the implementation a literal paper reproduction.
- **Compute ownership:** qualifying experiments require a supported isolated job runner with frozen evaluator/data inputs, owned descendant cleanup, configurable wall-clock limit, and a compute lease held until process disposal. If unavailable, allow a clearly labelled supervised/unconfined run but withhold full integrity-passed status. Pause has a configurable checkpoint deadline; reaching it reports “waiting for checkpoint” with cancel available, never silently kills or labels the process paused.

### Operational integrity reports

Every audit records `pass`, `fail`, `inconclusive`, `skipped` or `stale`, an auditor/engine identity, dependency hashes and evidence links. Only four current passes plus an intact export manifest permit the complete integrity-passed designation.

1. **Score reproduction:** rerun the frozen code/evaluator/data configuration and compare each claimed number within protocol-declared tolerances, including seeds/uncertainty rules. Missing results or an unavailable runner are inconclusive. An agent saying “reproducible” without a rerun receipt is insufficient. Record baseline coverage separately; the paper's appendix example explicitly audits only the proposed method, so our UI must not imply the baseline was independently audited by that receipt.
2. **Specification:** verify evaluator and split hashes, prohibited inputs/changes, and task-specific constraints using executable checks where available plus a cited semantic review. A detected violation fails; unavailable enforcement is inconclusive. Hash equality alone does not prove absence of leakage.
3. **References:** resolve each cited work and compare title/authors/year/identifier with retrieved metadata. Unsupported or mismatched entries fail; unreachable verification is inconclusive. This proves citation identity, not that a paper supports every interpretation; claim-support review is separate.
4. **Method/code:** map each material algorithmic/manuscript claim to code revision and execution evidence; report missing or contradictory implementation. This includes removed components after ablations so obsolete mechanism claims cannot survive into the draft.

Changing code, evaluator, data, protocol or claimed metrics invalidates reproduction and specification reports and all dependent comparisons. A method/code change invalidates downstream ablations, draft evidence and method alignment. Bibliography changes invalidate reference verification. Manuscript changes invalidate claim alignment; numerical claim changes also invalidate score-claim linkage. Pure visual layout changes do not invalidate experiment receipts, but do create a new manuscript/export hash.

## Scientific and product boundaries

The paper reports 86 successful outputs from 107 problems and 25.2% average relative gain across successful cases. Automated review acceptance is not real venue acceptance. Table 5 shows the held-out reviewer acceptance falling from 73.5% after one rebuttal round to 69.4% after two while the optimizing reviewer's score rises. Preserve independent evaluation and avoid optimizing indefinitely against the same reviewer.

The reported average cost is $3,765 including VMs and tokens, and the workflow typically runs for 2–3 days. Cheaper routes and smaller runs are valid adaptations, not evidence of equal scientific quality. No UI or prompt can promise 100% correct research or reproduce those results without measured runs.

Support both a paper-configuration run and a supervised run with explicit stage/compute limits. Approval boundaries already granted for a project should persist; do not re-prompt for every step. A mode click alone does not authorize unlimited spending or data access. In particular, this design does not reopen closed ISL experiments, authorize new ISL training or open reserved data.

## PolarisGo parity acceptance matrix

Verify against the public video: run selection; stage-grouped file tree; expandable trajectory/report; baseline and outcome tables; usage/time display with honest availability; source opening; run-grounded assistant. Extend with executable research stages, pause/cancel/recovery, hypothesis lineage, manuscript revisions and integrity receipts. Full private-product parity is unclaimable; track each demonstrated feature and each paper behavior separately.

## Verification and rollout

1. Pure controller checks exercise Good/Bad/Engineer, all loop bounds, no-good termination, previous-best preservation, changed-method invalidation and stale-audit rejection.
2. Real DSH loop with a deterministic adapter proves native Research preset activation, shared Conductor queue, correct session ownership, structured outputs, continuation, cancellation and resume. Scripted model tests establish control flow, not research quality.
3. Real local toy experiments exercise commands, process cleanup, subset/full comparisons, failed attempts, ablations and reproducibility checks. Deliberately alter evaluator/code/data and prove the audits catch it.
4. Assembled DSH browser checks cover a mode click, project creation/import, persistent stage/files view, comparison, evidence links, real assistant handoff, navigation away/back, restart/reconnect and keyboard/laptop layout. Verify UI actions and model tools produce the same saved revisions.
5. A bounded live-model acceptance run in a disposable project proves actual route access and end-to-end execution. Capture provider evidence, runtime, artifacts and qualification limits. Never describe mock data or deterministic-adapter output as this result.
6. Package and install through the desktop plugin manager after a fresh check that affected sessions/workers are idle; preserve existing profile/settings and keep a rollback bundle. Verify the installed workbench and native mode, not merely a successful package-manager receipt.

The user asked for a complete mode. Completion requires passing the relevant controller, host, browser, process and live integration acceptance checks, with any unavailable capability explicitly identified. A polished mock alone does not complete implementation.
