# Research Studio Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox syntax for tracking.

**Goal:** Implement the approved native Research mode, persistent research workbench and right-docked source-linked chat.

**Architecture:** An additive ESM Cordis extension owns a revisioned project store and deterministic research controller. Native DSH sessions supply the real assistant, Conductor supplies model-worker admission, and an owned process runner supplies experiment receipts. One validated service backs tools and UI.

**Tech Stack:** Node >=22.19, browser JavaScript/React from DSH's module table, native Node test runner, installed DSH 0.2.1-rc.2 APIs.

**Spec:** ../specs/2026-11-02-research-studio-design.md (approved by user).

## Global Constraints

- Add a native Research preset and Research Studio panel; preserve existing modes and active sessions.
- Right-docked real chat shares the project's native DSH session, transcript and stream. Source preview must preserve chat history.
- No scientific result is valid without execution evidence; agent judgments and deterministic-adapter tests are labelled appropriately.
- Reuse Conductor's admission, preserve Flash max, exclusions and assigned/observed routes. No duplicate worker pool.
- Paper limits: 16 limitation, four experiment rounds/four-success exit, two engineering, one ablation refinement, two peer review rounds/score 8, one meta refinement. Eight seeds and initial-round mapping are documented adaptations.
- Store project IDs rather than caller-controlled absolute paths; revision and idempotency checks; reject symlink escapes and cross-project ownership.
- No real pre-existing research is launched. Live acceptance uses a disposable bounded project only.

## Review Focus

- A restart during an experiment must not duplicate the process or falsely pass an audit.
- Project switching while work is active must preserve the originating session and attempt binding.
- Malformed model output is infrastructure failure, not scientific rejection or a fresh free idea round.
- Untrusted paper/source content cannot redefine the protocol, root directory or spending authorization.
- Streaming disconnect, source preview and mode navigation must preserve transcript and show actionable errors.

---

### Task 1: Durable controller, evidence and experiments

**Files:** `src/store.js`, `src/controller.js`, `src/experiments.js`, `src/service.js`, `tests/domain.test.js`, `tests/experiments.test.js`.

**Interfaces:** Export `createResearchService({root, dispatch?, onChange?})`, returning async `list()`, `create({title,question,cwd,sessionId?,policy?})`, `load(projectId)`, `command(projectId,{action,expectedRevision,idempotencyKey,...data})`, `readArtifact(projectId,path)`, `dispose()`. `dispatch({projectId,runId,stage,prompt,signal,sessionId})` returns a structured stage packet. Project snapshot has `id,title,question,cwd,sessionId,revision,status,stage,stages,ideas,experiments,reviews,audits,events,policy,runs,activeRunId,files`. `command` covers bind, start, pause, resume, cancel, record, experiment, audit, export, source import; reject unknown actions. Use explicit structured packet validators and documented terminal transitions.

- [x] Write tests for revisions/idempotency, ownership, path/symlink escapes, all bounded transitions, Good/Bad/Engineer, exhausted/no-good behavior, invalidation, restart, process cancellation and receipt hashes.
- [x] Run `node --test tests/domain.test.js tests/experiments.test.js` and observe initial failure.
- [x] Implement the store, controller and owned process runner; ensure supervised/unconfined receipts cannot count as a full integrity pass.
- [x] Run tests, inspect actual toy experiment artifacts, self-review and commit only Task 1 files.

### Task 2: Workbench with persistent chat dock

**Files:** `client.js`, `src/client-state.js`, `tests/client.test.js`, `README.md` (UI controls section).

**Interfaces:** React client uses `/research-studio/api` JSON `{operation:'list'|'create'|'load'|'command'|'artifact'|'chat'|'messages'|'stop',projectId?,...}`; responses `{ok:true,value}` or `{ok:false,error:{code,message}}`. `chat` submits real text to the project native session; `messages` returns native projected messages, live activity and stream text. Server adapter is Task 3. Client registers `sidebar.panellist` and `main` with id `research-studio`. Follow Deckforge module-loader registration.

- [x] Write state-level tests for project selection, run context, source preview and transcript persistence; run them red.
- [x] Build the workbench from Terra's exploratory reference in `/mnt/kingston/Improving Deepseek/outputs/research-studio-mock/`, prioritizing a genuine multiline chat composer, stop, native streaming state, evidence citations, stage/file tree, trajectory, ideas, experiment tables, audit reports and versioned export. Empty/error/loading states must function; production contains no canned data.
- [x] Run Node checks and client tests; inspect source for escaped untrusted content and no accidental real execution on navigation. Commit Task 2 files.

### Task 3: Host tools, native mode and Conductor bridge

**Files:** `index.js`, `src/routes.js`, `src/dsh-adapter.js`, `src/tools.js`, `src/guidance.js`, `cordis.patch.yml`, `package.json`, `tests/host.test.js`, `integration/conductor/*`.

**Interfaces:** Mount one research service. Host JSON route supplies Task 2 contract, requires host session authorization and validated project ownership. Tools use the same command handler. Research preset includes existing ordinary DSH tools and scoped research guidance. Conductor adapter uses its existing scheduler through a versioned bridge; it must support Research stage jobs without generic Conductor planning guard conflicts. Native session API supplies create, history, submit, interrupt and streaming observation.

- [x] Write failing registration/route/session-binding/bridge tests using real DSH testkit where practical.
- [x] Implement host and native mode; integrate current Conductor 0.4 source in an isolated copy, preserving its tests and package compatibility.
- [x] Run focused real-loop tests, packaging checks and an isolated DSH profile smoke. Verify mode/catalog/plugin registrations and real native transcript roundtrip; test read-only behavior in other modes.
- [x] Commit Task 3 files and record exact host qualification.

### Task 4: Review, installed acceptance and delivery

**Files:** `VERIFICATION.md`, `CHANGELOG.md`, `docs/acceptance.md`, package artifacts and deployment records outside source.

- [x] Fresh reviewer checks the whole immutable diff for spec and correctness. Fix important findings with reproductions.
- [ ] Run full extension tests and relevant Conductor checks. Run real local toy subset/full/ablation/reproduction exercises and a bounded live route acceptance if available.
- [ ] Check affected live sessions/workers are idle; install via desktop plugin manager, preserving settings and rollback. If active work persists, finish isolated qualification and report deployment pending honestly.
- [ ] Verify actual installed Research preset/workbench and chat source binding. Preserve browser-policy restrictions: the mock's file URL denial must not be bypassed with alternate browser access. Use authorized supported host tests and only browser actions permitted by the environment.
- [ ] Publish no remote release without authorization; deliver package, implementation paths, test evidence and remaining material limits.
