# Task 1: Optional native execution transport

Implemented in the existing feature checkout. No running host, profile, provider credential, or worker was changed by this implementation task.

## Delivered behavior

- Research 0.3.1 defaults to Normal native execution. Start run now has a visible Normal / Conductor selector. The service validates and saves the selected transport on the run and supplies it to every stage dispatch. Resume payloads cannot switch an existing run. `executionBackend` in native extension settings supplies the new-run default. An installed Conductor bridge never silently selects Conductor execution.
- Normal uses genuine `ctx.subagents.startActivation`, explicitly selecting the native `spawn` provider with `outputSchema`, `maxDepth: 1`, and caller delivery. Provider capabilities must support fresh local context, continuable native creation, model options, structured output, and depth limits. There is no direct HTTP/model-provider or fixture fallback.
- Both role pairs can be explicitly configured with provider, model, and reasoning effort. Native default inheritance uses the SDK's `parentAgentOptionsForDelegation`: latest native request-header configuration, falling back to the parent's creation options before the first request. Explicit model changes retain the SDK's route-specific reasoning-default behavior. BharatCode DeepSeek Flash is forced to max; Astra and Qwen 27B are rejected.
- Native child creation sets approval policy never. Critics receive a restricted evidence-reading tool allowlist, enforced by the native Tools service. Native depth limits and delegation guards block nested workers. Research's preset delegation guard already blocks ordinary generic delegation and now describes both transports.
- Assigned routes are saved separately from actual llm/stream observations. Observed model/reasoning is read from actual stream options and validated against explicit assignment. Usage is aggregated from native assistant message/attempt records; missing provider usage remains incomplete with unknown total tokens.
- The admission/lease/abort/cleanup state machine was ported without changing its algorithm from the companion Conductor Research bridge into `src/execution-core.js`. It claims owners synchronously, retains leases after failed durability or uncertain cleanup, waits for child disposal before releasing permits, closes admission after cleanup failure, refuses concurrent/conflicting owner work, and preserves stage timeout semantics.
- Durable owner leases use the existing native plugin Session record protocol, including owner identity so forks cannot inherit ownership. Native-only leases survive adapter disposal and reconcile before public operations. Paused runs and unresolved experiment cleanup keep their lease. Terminal clean snapshots release it. When Conductor is present, the adapter reserves/releases its shared owner lease instead.
- Releasing a Conductor-held owner lease also clears any native runner lease cache, so a completed native run can reuse its owner for a later run. A regression dispatches two sequential runs through that combination.
- Native BharatCode children share one runtime-level permit without Conductor. With Conductor installed, native execution requires and uses its optional `acquireStagePermit` API, preserving its existing workerAdmission/provider scheduling. Older installed companion builds without this method fail clearly instead of creating a competing native pool.
- Companion parent model defaults now apply only in Conductor mode. Normal Research chat retains its native selected route regardless of Conductor presence; the independent Flash max reasoning hook remains active. A real runtime regression was confirmed failing before this predicate fix and passing afterward.
- Companion Conductor 0.4.3 exposes that optional method through its existing bridge, delegates to its existing admission dependency, and rejects admission after bridge disposal. It adds no new scheduler and does not select transport.
- Native Sessions/Subagents runtime imports are declared host SDK peers to preserve class identity. Capabilities expose stage execution availability and the configured transport independently from the optional conductorBridge flag. Existing client did not gate execution on conductorBridge.

## Validation

Tests were written before native implementation; the initial native suite failed because the module was absent. New coverage includes native structured stage execution without Conductor, role override/inheritance, exclusions, Flash max, critic policy, observed routes/provider usage, concurrent owner refusal, abort waiting for child disposal, durable native-only reconciliation, unresolved cleanup retention, shared Conductor permit acquisition, native-only BharatCode serialization, and cancellation before queued child start.

A real native SDK integration test mounts the actual SubagentRuntime, actual spawn backend and real agent loop with a scripted LlmAdapter. The native critic commits a structured_output packet with no Conductor installed. Existing mounted bridge scope test now explicitly selects Conductor. Existing actual-factory DOM test checks the visible Normal/Conductor selector and exact start payload. Service regression proves saved Conductor choice survives a resume request attempting to select native.

- Research `npm run check`: 117/117 tests passed after the legacy compatibility fix. Final targeted `node --test tests/native-execution.test.js`: 10/10 passed after adding the paired lease-cache release regression.
- Companion `npm run check`: passed.
- Final companion `npm test -- tests/research-bridge.spec.ts tests/chat-mode-runtime.spec.ts tests/research-runtime.spec.ts`: 21/21 tests passed across three files.
- Companion `npm run build`: passed.

One earlier Research full-suite run produced a transient failure in the pre-existing full lifecycle scientific fixture (`Cannot set properties of undefined (setting status)`). Its isolated rerun and the following complete 116-test run passed. No unrelated service algorithm was changed to address that transient.

## Limits and deployment notes

- Scripted native integration verifies real SDK worker creation, structured completion and tool policy; it is not paid-provider or account-entitlement qualification. Live model checks and profile activation remain root-owned Task 2.
- Normal execution with an installed Conductor requires companion 0.4.3's shared permit method. Install reviewed packages only after checking affected sessions and children idle.
- Historical runs without an executionBackend field retain Conductor, the only historical transport; a persisted pre-upgrade fixture regression confirms native-default upgrade does not switch its resumed route. New runs persist their choice. The UI selector is shown only in the new-run form, so a paused/running run cannot switch transports.
- Critic restrictions intentionally omit HarnessMM status from the reading allowlist. HarnessMM is a global llm/stream integration, so the Research extension does not disable, replace, or copy it; ordinary parent Research chat retains its preset tools. No additional copy graph or chat model override was introduced.

## Independent review fix round 1

The independent reviewer correctly identified a blocking lifecycle callback mismatch. The target SDK emits `subagent/start` and `subagent/end` with one payload argument; its parent is encoded in the scoped event receiver. The previous `(info, parent)` callbacks threw inside the SDK's contained listener publisher and could miss external ordinary work.

The callbacks now use ordinary functions and the supported `carrierKeyOf(this)` API from the host-owned `@deepseek-ai/dsh-scope` peer. Start and end bookkeeping therefore use the actual parent's scope identity. Two real SDK regressions start an actual external activation (absent from the local agent list), refuse Research reservation while it is active, finish it normally, and then successfully reserve/release the Research owner. The early-observer case isolates the event tracker from the separate late-observer scan, so a broken lifecycle callback cannot be masked by recovery logic. The late-observer case registers Research after the external child already started.

The SDK's catalog listing does not provide authoritative external activity: its activity field checks native Sessions. Instead the supported `waitForChildren(parent)` query inspects the manager's real local/external/materializing work without cancelling children. Native admission accepts only a completed `false` answer within the current event-loop turn; a pending observation or a `true` answer is conservatively refused as ordinary busy work. This may refuse a just-completed child until a retry, which is preferable to overlapping unknown work. The SDK has no observer-only cancellation parameter. Repeated busy admissions reuse one pending observation per parent, and terminal lifecycle edges invalidate it; a regression checks the underlying query is called once across repeated refusals. No ordinary child is cancelled by this check.

Writable Normal stages now also append the same authorized sandbox/mode and permission/preset records as the existing Conductor writable Research path. Approval remains never; critics retain their read-tool restriction and do not receive those writable policy records. A new test was observed failing before this parity fix and passing afterward.

Validation for the final review fix: `node --test tests/native-execution.test.js tests/native-loop.test.js` passed 18/18. Final `npm run check` passed 121/121 tests (23.2 seconds), including syntax/build and the complete Research test suite. The earlier single-payload regression was observed failing against the original code (reservation reached persistence instead of refusing active ordinary external work), then passing after the fix.

## Live integration prompt clarification

Task 2's root operator reported a genuine Normal execution with Conductor absent: the assigned and observed model was BharatCode DeepSeek Flash at max reasoning, with real provider usage and HarnessMM activity recorded. The native worker completed a structured packet. The service then correctly rejected its evidence values because the model returned Markdown/rich citation strings and descriptive hash/revision metadata rather than raw registered artifact paths. This establishes the route and provider execution, while the initial packet remains an integration failure rather than a scientifically accepted stage.

The product now supplies one shared packet evidence instruction in both `controller.promptFor` and the adapter's stage handoff. Every evidence array entry must be an exact registered project-relative artifact path, with an explicit raw-path example. Markdown, research: links, #L fragments, narrative, hashes, revisions and byte metadata are prohibited in those arrays; source discussion and rich citations belong in separate prose fields. Evidence and integrity validators were not relaxed or changed.

A focused regression covering both prompt boundaries was observed failing before the clarification and passing afterward. The complete adapter suite passed 15/15. Final `npm run check` passed 122/122 tests (23.0 seconds). The live smoke project was not opened, resumed, edited or otherwise touched by this implementation task; root retains ownership of its follow-up and preserves the initial rejected packet as integration evidence.
