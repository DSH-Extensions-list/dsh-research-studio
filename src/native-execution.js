/** Native fresh-context stage execution; no direct provider or fixture fallback. */
import { AsyncLocalStorage } from 'node:async_hooks';
import { carrierKeyOf } from '@deepseek-ai/dsh-scope';
import { parentAgentOptionsForDelegation } from '@deepseek-ai/dsh-subagent';
import { appendPluginRecord, pluginRecordOf } from '@deepseek-ai/dsh-session';
import { createResearchBridge, summarizeResearchUsage } from './execution-core.js';
const service = (ctx, name) => ctx.get ? ctx.get(name) : ctx[name];
const LEASE = 'plugin:conductor/research-lease'; // Shared durable ownership protocol.
const READ_TOOLS = ['read', 'read_image', 'glob', 'grep', 'web_search', 'web_fetch', 'research_status', 'research_source'];
const DELEGATION = new Set(['conductor_dispatch', 'subagent', 'subagent_fork', 'workflow', 'send_message', 'interrupt_agent']);
export function validateResearchModel(model) {
    if (!model?.provider || !model.model)
        throw Error('Research requires an explicit registered native provider/model route');
    if (/astra|qwen.*27[._ -]?b/i.test(model.model))
        throw Error(`Model ${model.model} is disabled by operator policy`);
    return { ...model, ...(model.provider === 'bharatcode' && model.model === 'deepseek-v4.1-flash' ? { reasoningEffort: 'max' } : {}) };
}
export function nativeExecutionAvailable(ctx) {
    const backend = service(ctx, 'subagents')?.getProvider('spawn');
    return !!(backend && !backend.inheritsParentContext && backend.prepareContinuable && backend.capabilities?.agentOptions && backend.capabilities?.outputSchema && backend.capabilities?.depthLimit);
}
export function createNativeExecution(ctx) {
    const sessions = service(ctx, "sessions"), subagents = service(ctx, "subagents"), llm = service(ctx, "llm");
    const launch = new AsyncLocalStorage(), children = new Map(), ordinary = new Map();
    const childObservations = new WeakMap();
    const sessionFor = id => sessions?.get(id) ?? ctx.agents?.get(id)?.session;
    let closed = false;
    function savedLease(id) {
        const session = sessionFor(id);
        if (!session)
            return;
        for (const event of [...session.snapshotEvents()].reverse()) {
            const record = pluginRecordOf(event);
            if (record?.type !== LEASE || record.data?.ownerId !== id)
                continue;
            const { projectId, runId, status } = record.data;
            if (!projectId?.trim() || !runId?.trim() || !['held', 'released'].includes(status))
                throw Error('Invalid durable Research owner lease');
            return status === 'held' ? { projectId, runId } : undefined;
        }
    }
    ctx.on?.('agent/created', ({ agent }) => {
        const state = launch.getStore();
        if (!state || agent.session.header.origin !== 'subagent')
            return;
        children.set(agent.id, state);
        state.agent = agent;
        if (state.readOnly)
            agent.ctx.tools.restrict({ allow: READ_TOOLS.filter(name => ctx.tools.get(name, state.parent) !== undefined) });
        else {
            agent.session.append('sandbox/mode', {mode:'danger-full-access',source:'delegation'});
            agent.session.append('permission/preset', {preset:'danger-full-access'});
        }
        agent.session.append('approval/policy', { policy: 'never', source: 'delegation' });
    });
    ctx.on?.('llm/stream', (options, next) => {
        const state = children.get(options.sessionId);
        if (state) {
            const observed = { provider: options.provider, model: options.model, ...(options.reasoningEffort === undefined ? {} : { reasoningEffort: options.reasoningEffort }) };
            validateResearchModel(observed);
            if (observed.provider !== state.model.provider || observed.model !== state.model.model || (state.model.reasoningEffort !== undefined && observed.reasoningEffort !== state.model.reasoningEffort))
                throw Error('Native Research route changed after assignment');
            state.onModel(observed);
        }
        return next();
    });
    ctx.on?.('agent/disposed', ({ agent }) => {
        const state = children.get(agent.id);
        if (state) {
            state.usage = summarizeResearchUsage(agent.session.snapshotEvents());
            children.delete(agent.id);
        }
        runner.cancelOwner(agent.id);
    });
    ctx.on?.('subagent/start', function(info) {
        const parent = carrierKeyOf(this);
        if (!parent?.id) throw Error('Native subagent lifecycle is missing its parent scope');
        if (!children.has(info.id)) {
            const active = ordinary.get(parent.id) ?? new Set();
            active.add(info.runId);
            ordinary.set(parent.id, active);
        }
    });
    ctx.on?.('subagent/end', function(info) {
        const parent = carrierKeyOf(this);
        if (!parent?.id) throw Error('Native subagent lifecycle is missing its parent scope');
        ordinary.get(parent.id)?.delete(info.runId);
        childObservations.delete(parent);
    });
    ctx.tools?.guard?.(exec => {
        if (!exec.agent || !DELEGATION.has(exec.name))
            return;
        if (children.has(exec.agent.id) || runner.active(exec.agent.id) || savedLease(exec.agent.id))
            return 'Research owns this session/run; finish or cancel its stage before ordinary delegation.';
    });
    const runner = createResearchBridge({
        readLease: savedLease,
        async writeLease(id, lease, status) {
            const session = sessionFor(id);
            if (!session || session.header.origin === 'subagent')
                throw Error('Research lease requires a live native owner session');
            appendPluginRecord(session, LEASE, { ownerId: id, ...lease, status });
            if (!await sessions.flush(session))
                throw Error('Research owner lease requires native session persistence');
        },
        allowed: agent => agent.session.header.origin !== 'subagent',
        busy: agent => (ordinary.get(agent.id)?.size ?? 0) > 0 || !!ctx.agents?.list?.().some(child => child.session.header.parentSession === agent.id && child.status === 'running' && !children.has(child.id)),
        async resolve(request) {
            if (closed)
                throw Error('Native Research admission is closed after a cleanup failure');
            if (!nativeExecutionAvailable(ctx))
                throw Error('Research requires a fresh-context local native backend with structured output, model options and depth limits');
            const parent = parentAgentOptionsForDelegation(request.agent);
            const model = validateResearchModel(request.model ?? { provider: parent.provider, model: parent.model, ...(parent.reasoningEffort === undefined ? {} : { reasoningEffort: parent.reasoningEffort }) });
            await llm.resolveModelInfo(model.provider, model.model, request.signal);
            return model;
        },
        acquire: async (model, signal) => {
            const bridge = service(ctx, 'conductorResearch');
            if (bridge?.version === 1) {
                if (typeof bridge.acquireStagePermit !== 'function')
                    throw Error('Native Research requires the optional shared stage permit API when Conductor is installed; upgrade the companion build');
                return bridge.acquireStagePermit(model, signal);
            }
            return acquireNativePermit(subagents, model, signal);
        },
        close: () => { closed = true; },
        async start(request, model, signal, onModel) {
            const state = { parent: request.agent, model, onModel, readOnly: request.readOnly ?? request.phase === 'critique' };
            return launch.run(state, async () => {
                const activation = await subagents.startActivation({ provider: 'spawn', label: `Research ${request.stage} · ${model.provider}/${model.model}`,
                    request: { parent: request.agent, prompt: [{ type: 'text', text: request.prompt }], ...(request.cwd ? { cwd: request.cwd } : {}), outputSchema: request.packetSchema,
                        ...(ctx.get?.('agentPresets') ? { agentPreset: 'research' } : {}), agentOptions: model, maxDepth: 1 }, signal, delivery: 'caller' });
                return { id: activation.childId, result: activation.result.then(value => ({ ...value, usage: state.usage ?? (state.agent ? summarizeResearchUsage(state.agent.session.snapshotEvents()) : undefined) })),
                    dispose: async () => { await activation.dispose(); if (state.agent) {
                        state.usage = summarizeResearchUsage(state.agent.session.snapshotEvents());
                        children.delete(state.agent.id);
                    } } };
            });
        }
    });
    // rc.2 exposes no live external-run enumeration. Its supported join query
    // includes external and materializing work even when this observer was
    // installed later. A pending join is a conservative busy refusal, never a
    // request to cancel or wait for that ordinary work before taking ownership.
    async function assertNoExistingChildren(agent) {
        if (!subagents?.waitForChildren) return;
        let observation = childObservations.get(agent);
        if (!observation) {
            observation = subagents.waitForChildren(agent);
            childObservations.set(agent, observation);
            observation.finally(() => {
                if (childObservations.get(agent) === observation) childObservations.delete(agent);
            }).catch(() => {});
        }
        const idle = await Promise.race([
            observation.then(joined => !joined),
            new Promise(resolve => setImmediate(() => resolve(false))),
        ]);
        if (!idle) throw Error('This owner already has active ordinary work');
    }
    return {
        ...runner,
        async reserveRun(request) {
            await assertNoExistingChildren(request.agent);
            return runner.reserveRun(request);
        },
        async runStage(request) {
            await assertNoExistingChildren(request.agent);
            return runner.runStage(request);
        },
    };
}
// One provider permit per native runtime, including across adapter hot reloads.
const permits = new WeakMap();
function acquireNativePermit(runtime, model, signal) {
    signal.throwIfAborted();
    if (model.provider !== 'bharatcode')
        return Promise.resolve(() => { });
    let queue = permits.get(runtime);
    if (!queue) {
        queue = { active: false, waiting: [] };
        permits.set(runtime, queue);
    }
    return new Promise((resolve, reject) => {
        const grant = () => {
            signal.removeEventListener('abort', abort);
            queue.active = true;
            let released = false;
            resolve(() => {
                if (released)
                    return;
                released = true;
                const next = queue.waiting.shift();
                if (next)
                    next();
                else
                    queue.active = false;
            });
        };
        const abort = () => { const index = queue.waiting.indexOf(grant); if (index !== -1)
            queue.waiting.splice(index, 1); reject(signal.reason); };
        if (queue.active) {
            queue.waiting.push(grant);
            signal.addEventListener('abort', abort, { once: true });
            if (signal.aborted)
                abort();
        }
        else
            grant();
    });
}
