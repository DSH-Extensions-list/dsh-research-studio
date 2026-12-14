# Research Studio

Maintained in [DSH-Extensions-list/dsh-research-studio](https://github.com/DSH-Extensions-list/dsh-research-studio). This branch targets Harness `0.3.0-rc.1`. Research sessions use the session store, and the API and export downloads require an authenticated owner.

Research Studio adds a research project workbench and a native Research session to DeepSeek Harness. The research service keeps project state, evidence and execution receipts; the workbench and assistant use the same project and native session.

## Workbench controls

Select Research in the native session picker or open Research Studio in the sidebar. Create a project with a question and an authorized working directory, or select an existing project. A new Research session can be bound to the new project. Selecting an existing project opens its native session. Creating a project or asking a question does not start research.

The left pane is a full project file explorer with nested folders, stage grouping, filtering, actual byte counts and distinct historical versions. The central panel navigation provides the research record, Literature, Trajectory, Ideas, Experiments, Ablations, Manuscript, Reviews, Audits and Exports. Select any workflow step to inspect its saved records or attach it to chat. A pending step does not acquire a result by being selected. Document tabs retain path, content hash and run identity. Asking about a source attaches its exact recorded version; a draft keeps that context when you browse elsewhere. Select a run to inspect its recorded trajectory, ideas, experiments, manuscript evidence, audits and exports. Registered PNG/JPEG/WebP/GIF figures preview inline, and supported PDFs open in a sandboxed viewer. File references in assistant messages open a source preview alongside the conversation; historical references can specify a content hash. The assistant uses the project's native transcript and shows streamed text and tool activity. Enter sends a message; Shift+Enter inserts a new line. Stop cancels the assistant turn, while Cancel run controls research execution.

Project creation exposes isolation and per-experiment timeout under Execution policy. Start run presents the configured policy and isolation before starting. Pause waits for a safe checkpoint; cancel requests termination. Failed or interrupted matrix cells require their explicit retry control. An unverified process cleanup blocks further admission. The project working directory can supply imported evidence files. Export creates a versioned manifest; its ZIP download is a separate authenticated action and may be unavailable when the bundle exceeds the server limit.

The workbench reports recorded status and evidence; it does not establish research quality or claim an audit passed without the service's evidence. Browser display and actual provider/runner behavior still depend on the installed host and its configured capabilities.

The header’s Run controls shortcut opens the saved execution controls and recovery form. Navigation and chat do not start or retry work.

Import accepts a relative path to an existing text or PDF file under the project's working directory. Research Studio records a copy as evidence; PDF text extraction is reported separately and may be unavailable. The overview shows the latest recorded route and usage where the native provider supplied them, along with bounded counters and elapsed time. Usage may cover only some calls.

## Installation and runtime

Use Node.js 22.19+ and DSH 0.3.0-rc.1. Run `pnpm install --frozen-lockfile` and `pnpm pack` to build the tarball. Install `dsh-research-studio` through DSH's extension/plugin manager using the supplied local tarball. The plugin manager keeps native SDK peers owned by the host, preserving the Session class identity used by durable lease records. Native preset detection reads full `projectionsBySession` values and passively refreshes a selected cold session; catalog summary values cannot select the Research workbench. Session binding requires a sequenced projection baseline and refuses migration-only cache hints.

Normal execution uses the native fresh-context `spawn` backend and works without Conductor. The optional companion Conductor build is required only when choosing Conductor execution, or for sharing its admission permit when it is installed. Install or replace extensions only when affected sessions and children are idle. Preserve the previous profile and package for rollback.

The bundle adds a Research preset and sidebar entry. Under **Run controls → Start run → Execution**, choose **Normal** (the default native transport) or **Conductor** before starting. The choice is saved on the run and remains fixed through pauses, resumes, and host recovery. Merely installing Conductor never selects it. The native Research extension setting `executionBackend: native | conductor` sets the initial choice for new runs. Older runs without a recorded choice retain Conductor, the transport used before Normal execution was added.

Worker/reviewer provider and model overrides default to blank. Normal stages inherit the native parent's latest request route via the host SDK, or its creation route before the first request. Set both `workerProvider`/`workerModel` or `reviewerProvider`/`reviewerModel` to override a role, and optionally set `workerReasoningEffort`/`reviewerReasoningEffort`. Conductor execution retains its saved role policies when these overrides are blank. BharatCode `deepseek-v4.1-flash` always uses `max`; Astra and Qwen 27B are rejected. Research records assigned and observed routes and provider-reported usage; absent usage stays incomplete.

Both transports use fresh local native children with structured output, depth one and approval policy `never`. Critics receive only evidence-reading tools. Run ownership is persisted in the native Session independently of Conductor and reconciled before public project operations resume. Paused runs and unresolved experiment cleanup retain their lease. With Conductor installed, Normal execution reserves its owner lease and acquires its shared provider permit through `acquireStagePermit`; an older companion lacking that API fails visibly. Without Conductor, a native runtime permits only one BharatCode child at a time. The official Muse CLI remains available for ordinary Conductor graphs and is not a Research packet transport.

The root plugin configuration accepts `projectsDir` (default `research/`, resolved relative to the host working directory), and optional paired `workerProvider`/`workerModel` or `reviewerProvider`/`reviewerModel` overrides. Configure both values in a pair or leave both blank. Every project also records its authorized experiment working directory and finite run policy. A project is bound to one native Research session. Local papers and existing evidence import from that working directory; missing prerequisites remain visible rather than creating a fictitious completed history.

Start launches the saved finite policy. Default supervised execution is explicitly unconfined. The explicit `bwrap` project policy provides the qualified Linux frozen-input, no-network execution profile; unavailable confinement is an execution error, never a silent downgrade. Failed/interrupted cells require explicit recovery, and unresolved process ownership blocks admission. Ordinary questions and source navigation do not start experiments.

## Scientific scope

The implementation follows ScientistTwo's limitation/novelty, baseline/subset/full, evolution, ablation, draft/review/rebuttal, meta-review and integrity sequence. Eight seeds and initial two-seed round mapping are documented adaptation choices. Changed methods receive a fresh bounded downstream review cycle. Reviews and novelty judgments remain model assessments, and actual code execution receipts are required for scientific comparisons. Four current audit passes are required for integrity-passed exports.

See [fidelity and acceptance](docs/acceptance.md), [domain contract](docs/domain-contract.md), and [verification](VERIFICATION.md) for the exact bounds, recovery semantics and qualification limits. The official PolarisGo public demonstration informed the interaction design; full private-product equivalence and equal research quality are not claimed.

## Development

Run `npm run check` for syntax plus the domain, process, native adapter, API, export and actual-factory DOM regressions. The native DSH development packages and React/jsdom dev dependencies must be available. Pack with the normal package manager after checks. The separate Conductor source requires its own TypeScript, test and build checks. No test needs a paid model by default; any live-provider qualification is recorded separately.


## Autonomous runs and conference output

New projects default to autonomous research. Starting an existing project can explicitly select Autonomous and a bounded automatic repair count (0–5 per failed experiment cell). After that initial execution request, the controller advances ordinary stages, independent reviews, bounded corrections and final export without repeated human approval. Successful cells are preserved. Pause/cancel remain available; exhausted limits or uncertain process ownership stop honestly. Historical run policies are retained.

Autonomous seed generation is incremental and preserves accepted ideas/review provenance across retry and restart. Revised manuscripts refresh bibliography and empirical claim mappings. Selected declared code is snapshotted, and reproduction uses frozen declared inputs in a separate owned workspace. An export is not proof that undeclared dependencies or a complete portable environment were captured.

Conference PDF generation uses the bundled, hash-pinned official ICLR 2025 style with recorded font/header adaptations. The renderer requires Pandoc and pdfLaTeX on the host, supports a restricted math vocabulary, Markdown tables and registered PNG/JPEG figures, and never labels output as accepted or submitted. Source, TeX, PDF, figures and rendering receipts are included when rendering succeeds. Missing tools or unsupported inputs produce an explicit unavailable/rejected status; a PDF is never fabricated.
