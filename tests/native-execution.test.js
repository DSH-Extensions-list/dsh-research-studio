import { testSession } from './session-fixture.js'
import test from 'node:test';
import assert from 'node:assert/strict';
import { createNativeExecution } from '../src/native-execution.js';
import { Session } from '@deepseek-ai/dsh-session-store';
function fixture() {
    const events = [], hooks = {}, calls = [], restrictions = [], records = [];
    const session = testSession('owner');
    session.requestHeader = () => ({ config: { provider: 'bharatcode', model: 'deepseek-v4.1-flash', reasoningEffort: 'low' } });
    const owner = { id: 'owner', session, options: {}, model: { current: () => session.requestHeader().config } };
    const ctx = {
        on: (name, fn) => { hooks[name] = fn; },
        tools: { guard(fn) { this.check = fn; }, get: () => ({}) },
        agents: { get: () => owner }, sessions: { get: () => session, flush: async () => true },
        llm: { resolveModelInfo: async () => ({}) },
        subagents: {
            getProvider: () => ({ continuable: true, inheritsParentContext: false, capabilities: { agentOptions: true, outputSchema: true, depthLimit: true } }),
            async startActivation(input) {
                calls.push(input);
                const child = { id: 'child', session: { id: 'child', header: { origin: 'subagent' }, append: (...a) => events.push(a), snapshotEvents: () => [{ type: 'assistant/message', data: { usage: { inputTokens: 2, outputTokens: 3, totalTokens: 5 } } }] }, ctx: { tools: { restrict: r => restrictions.push(r) } } };
                hooks['agent/created']({ agent: child });
                await hooks['llm/stream']({ ...input.agentOptions, sessionId: 'child' }, async () => { });
                return { childId: 'child', result: Promise.resolve({ stopReason: 'completed', structured: { ok: true } }), dispose: async () => { hooks['agent/disposed']({ agent: child }); } };
            }
        }
    };
    const request = { agent: owner, stage: 'critique', phase: 'critique', prompt: 'Inspect evidence', packetSchema: { type: 'object' }, projectId: 'p', runId: 'r', signal: new AbortController().signal };
    return { ctx, owner, request, calls, restrictions, events, records, hooks };
}
test('native structured workers run without Conductor, inherit native route, enforce critics and report usage', async () => {
    const f = fixture(), runner = createNativeExecution(f.ctx);
    const result = await runner.runStage(f.request);
    assert.deepEqual(result.packet, { ok: true });
    assert.equal(f.calls[0].provider, 'spawn');
    assert.equal(f.calls[0].maxDepth, 1);
    assert.equal(f.calls[0].agentOptions.reasoningEffort, 'max');
    assert.equal(result.model.observed.model, 'deepseek-v4.1-flash');
    assert.equal(result.usage.totalTokens, 5);
    assert.ok(!f.restrictions[0].allow.includes('bash'));
    assert.ok(f.events.some(([type, data]) => type === 'approval/policy' && data.policy === 'never'));
    await runner.dispose();
});
test('native explicit routing, exclusions and capability checks fail visibly', async () => {
    const f = fixture(), runner = createNativeExecution(f.ctx);
    const result = await runner.runStage({ ...f.request, model: { provider: 'other', model: 'sol', reasoningEffort: 'high' } });
    assert.equal(result.model.assigned.model, 'sol');
    await assert.rejects(runner.runStage({ ...f.request, model: { provider: 'x', model: 'gpt-astra' } }), /disabled/);
    f.ctx.subagents.getProvider = () => ({ inheritsParentContext: true });
    await assert.rejects(runner.runStage(f.request), /fresh-context/);
    await runner.dispose();
});
test('durable native leases survive unload, guard generic delegation and refuse conflicting owners', async () => {
    const f = fixture();
    let runner = createNativeExecution(f.ctx);
    await runner.reserveRun({ agent: f.owner, projectId: 'p', runId: 'r' });
    assert.match(f.ctx.tools.check({ agent: f.owner, name: 'subagent' }), /Research/);
    await runner.dispose();
    runner = createNativeExecution(f.ctx);
    await assert.rejects(runner.reserveRun({ agent: f.owner, projectId: 'other', runId: 'r2' }), /another Research/);
    await runner.releaseRun('owner', 'r', 'p');
    assert.equal(f.ctx.tools.check({ agent: f.owner, name: 'subagent' }), undefined);
    await runner.dispose();
});
test('same-owner concurrent stages refuse admission and abort waits for child cleanup', async () => {
    const f = fixture();
    let finish, entered;
    const started = new Promise(r => entered = r);
    let disposed = false;
    f.ctx.subagents.startActivation = async () => { entered(); return { childId: 'c', result: new Promise(r => finish = r), dispose: async () => { disposed = true; finish({ stopReason: 'cancelled' }); } }; };
    const runner = createNativeExecution(f.ctx), abort = new AbortController();
    const work = runner.runStage({ ...f.request, signal: abort.signal });
    work.catch(() => { });
    await started;
    await assert.rejects(runner.runStage(f.request), /active work/);
    abort.abort();
    await assert.rejects(work);
    assert.equal(disposed, true);
    await runner.dispose();
});
test('Conductor optional permit is shared without changing native execution and old bridges fail clearly', async () => {
    const f = fixture();
    let acquired = 0, released = 0;
    f.ctx.conductorResearch = { version: 1, acquireStagePermit: async () => { acquired++; return () => released++; } };
    const runner = createNativeExecution(f.ctx);
    await runner.runStage(f.request);
    assert.equal(acquired, 1);
    assert.equal(released, 1);
    assert.equal(f.calls.length, 1);
    delete f.ctx.conductorResearch.acquireStagePermit;
    await assert.rejects(runner.runStage(f.request), /shared stage permit/);
    await runner.dispose();
});
test('native run transport choice persists at admission and cannot be changed by resume payloads', async (t) => {
    const fs = await import('node:fs/promises'), os = await import('node:os'), path = await import('node:path');
    const { createResearchService } = await import('../src/service.js');
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'research-transport-'));
    const calls = [];
    const service = await createResearchService({ root: dir, dispatch: async (r) => { calls.push(r); throw Error('stop at admission'); } });
    t.after(async () => { await service.dispose(); await fs.rm(dir, { recursive: true, force: true }); });
    let p = await service.create({ title: 'Route choice', question: 'Routing', cwd: dir, sessionId: 'owner' });
    await assert.rejects(service.command(p.id, { action: 'start', executionBackend: 'invalid', expectedRevision: p.revision, idempotencyKey: 'invalid' }), /executionBackend/);
    p = await service.command(p.id, { action: 'start', executionBackend: 'conductor', expectedRevision: p.revision, idempotencyKey: 'start' });
    while (!calls.length)
        await new Promise(r => setTimeout(r, 5));
    assert.equal(calls[0].executionBackend, 'conductor');
    assert.equal(p.runs[0].executionBackend, 'conductor');
    // The stage always receives saved run transport, never a mutable snapshot override.
    while ((p = await service.load(p.id)).status === 'running')
        await new Promise(r => setTimeout(r, 5));
    assert.equal(p.runs[0].executionBackend, 'conductor');
    await service.command(p.id, { action: 'resume', executionBackend: 'native', expectedRevision: p.revision, idempotencyKey: 'resume' });
    while (calls.length < 2)
        await new Promise(r => setTimeout(r, 5));
    assert.equal(calls[1].executionBackend, 'conductor');
});
test('native-only adapters restore leases before admission and preserve unresolved cleanup', async () => {
    const { createDshAdapter } = await import('../src/dsh-adapter.js');
    const f = fixture();
    let adapter = createDshAdapter(f.ctx);
    const project = { id: 'p', sessionId: 'owner', activeRunId: 'r', status: 'paused' };
    await adapter.restoreProjects([project]);
    await adapter.dispose();
    adapter = createDshAdapter(f.ctx);
    await adapter.restoreProjects([{ ...project, status: 'cancelled', pendingExperiment: { pid: 42 } }]);
    await assert.rejects(adapter.syncProject({ ...project, id: 'other', activeRunId: 'r2' }), /another Research/);
    await adapter.syncProject({ ...project, status: 'cancelled', pendingExperiment: null });
    await adapter.syncProject({ ...project, id: 'other', activeRunId: 'r2' });
    await adapter.dispose();
});
test('native runtime serializes BharatCode across owners and queued cancellation never starts a child', async () => {
    const f = fixture();
    let finish, entered;
    const started = new Promise(r => entered = r);
    let launches = 0;
    f.ctx.subagents.startActivation = async () => { launches++; entered(); return { childId: 'c', result: new Promise(r => finish = r), dispose: async () => { finish({ stopReason: 'cancelled' }); } }; };
    const runner = createNativeExecution(f.ctx), firstAbort = new AbortController(), secondAbort = new AbortController();
    const first = runner.runStage({ ...f.request, signal: firstAbort.signal });
    first.catch(() => { });
    await started;
    const second = runner.runStage({ ...f.request, projectId: undefined, runId: undefined, agent: { id: 'second', session: testSession('second'), model: f.owner.model, options: { provider: 'bharatcode', model: 'deepseek-v4.1-flash' } }, signal: secondAbort.signal });
    second.catch(() => { });
    await new Promise(r => setImmediate(r));
    assert.equal(launches, 1);
    secondAbort.abort();
    await assert.rejects(second);
    assert.equal(launches, 1);
    firstAbort.abort();
    await assert.rejects(first);
    await runner.dispose();
});

test('historical runs without transport retain Conductor after native-default upgrade',async(t)=>{
 const fs=await import('node:fs/promises'),os=await import('node:os'),path=await import('node:path');
 const {createResearchService}=await import('../src/service.js');
 const {createStore}=await import('../src/store.js');
 const dir=await fs.mkdtemp(path.join(os.tmpdir(),'research-legacy-transport-'));
 let service; t.after(async()=>{await service?.dispose();await fs.rm(dir,{recursive:true,force:true});});
 const dispatch=async()=>{throw Error('stop at admission');};
 service=await createResearchService({root:dir,dispatch});
 let p=await service.create({title:'Legacy',question:'Legacy resume',cwd:dir,sessionId:'owner'});
 p=await service.command(p.id,{action:'start',executionBackend:'conductor',expectedRevision:p.revision,idempotencyKey:'start'});
 while((p=await service.load(p.id)).status==='running')await new Promise(r=>setTimeout(r,5));
 await service.dispose();
 const store=await createStore(dir);p=await store.load(p.id);delete p.runs[0].executionBackend;p.revision++;
 await store.save(p,{type:'legacy-fixture'});await store.close();
 let route; service=await createResearchService({root:dir,executionBackend:'native',dispatch:async r=>{route=r.executionBackend;throw Error('stop');}});
 p=await service.load(p.id);await service.command(p.id,{action:'resume',expectedRevision:p.revision,idempotencyKey:'resume'});
 while(!route)await new Promise(r=>setTimeout(r,5));
 assert.equal(route,'conductor');
});

test('terminal release clears native cached ownership when Conductor owns the durable reservation',async()=>{
 const {createDshAdapter}=await import('../src/dsh-adapter.js');
 const f=fixture(); f.ctx.conductorResearch={version:1,reserveRun:async()=>{},releaseRun:async()=>{},acquireStagePermit:async()=>()=>{}};
 const adapter=createDshAdapter(f.ctx),request={...f.request,sessionId:'owner',snapshot:{}};
 delete request.agent;
 await adapter.dispatchStage(request);
 await adapter.syncProject({id:'p',sessionId:'owner',activeRunId:'r',status:'completed_unverified'});
 await adapter.dispatchStage({...request,runId:'second'});
 await adapter.dispose();
});

test('native writable stages retain authorized Conductor permission parity while critics stay restricted',async()=>{
 const f=fixture(),runner=createNativeExecution(f.ctx);
 await runner.runStage({...f.request,phase:'implementation',readOnly:false});
 assert.ok(f.events.some(([type,data])=>type==='sandbox/mode'&&data.mode==='danger-full-access'));
 assert.ok(f.events.some(([type,data])=>type==='permission/preset'&&data.preset==='danger-full-access'));
 assert.equal(f.restrictions.length,0);
 await runner.dispose();
});
