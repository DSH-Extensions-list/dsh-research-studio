import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { JSDOM } from 'jsdom';

function load() {
  const context = { React, h: React.createElement, label: x => String(x ?? '').replaceAll('_', ' '), asArray: x => Array.isArray(x) ? x : [], Record: ({value}) => React.createElement('pre', null, JSON.stringify(value)), Advanced: () => null };
  vm.createContext(context);
  vm.runInContext(fs.readFileSync(new URL('../src/client-research-panels.js', import.meta.url), 'utf8') + '\nthis.api={deriveStageState,ResearchStageDeck,ResearchPaperPanel};', context);
  return context.api;
}
test('stage states use selected attempts and accepted records, never workflow order', () => {
  const {deriveStageState} = load();
  const project = {status:'running', stage:'audit', stages:[{runId:'other',stage:'protocol',packet:{}}]};
  const run = {id:'old',stage:'review',status:'paused',attempts:[{stage:'review',status:'execution_error'}]};
  assert.equal(deriveStageState(project,run,'review'), 'Failed');
  assert.equal(deriveStageState(project,run,'protocol'), 'Pending');
  assert.equal(deriveStageState(project,null,'protocol'), 'Not started');
  assert.equal(deriveStageState(project,{id:'done',status:'completed_unverified',stage:'audit'},'complete'), 'Completed (unverified)');
  assert.equal(deriveStageState(project,{id:'live',status:'running',stage:'audit'},'complete'), 'Pending');
  assert.equal(deriveStageState(project,{...run,attempts:[{stage:'review',status:'completed'}]},'review'), 'Completed');
  assert.equal(deriveStageState(project,{...run,attempts:[{stage:'review',status:'cancelled'}]},'review'), 'Cancelled');
  assert.equal(deriveStageState(project,{...run,attempts:[{stage:'review',status:'unfamiliar'}]},'review'), 'Unknown');
});
test('paper panels isolate run records, retain exact source version, and ask from pending stages', () => {
  const api = load(), dom = new JSDOM('<div id="root"></div>');
  globalThis.window=dom.window;globalThis.document=dom.window.document;globalThis.IS_REACT_ACT_ENVIRONMENT=true;
  const root=createRoot(document.getElementById('root')), calls=[];
  const file={path:'sources/p.txt',sha256:'old-hash',runId:null,stage:'protocol'};
  const project={stage:'audit', sources:[{id:'s',title:'Shared paper',artifact:file.path,sha256:'old-hash'}], files:[{...file,sha256:'new-hash',runId:'new'}],fileVersions:[file],stages:[{runId:'old',stage:'limitations',packet:{limitations:[{id:'l',text:'Old limitation',source:file.path,excerpt:'Saved excerpt',verified:true}]}},{runId:'new',stage:'limitations',packet:{limitations:[{text:'Secret new limitation'}]}}],reviews:[{runId:'new',stage:'review',score:10}],policy:{maxReviewRounds:3,reviewAcceptScore:9}};
  const run={id:'old',stage:'review',status:'paused',attempts:[],policy:{maxReviewRounds:2,reviewAcceptScore:8}};
  const props={project,run,runId:'old',onAsk:(...args)=>calls.push(['ask',...args]),onSelect:id=>calls.push(['select',id]),onOpen:f=>calls.push(['open',f])};
  act(()=>root.render(React.createElement(api.ResearchPaperPanel,{...props,view:'Literature'})));
  assert.match(document.body.textContent,/Old limitation/);assert.doesNotMatch(document.body.textContent,/Secret new/);assert.match(document.body.textContent,/Shared/);
  act(()=>[...document.querySelectorAll('button')].find(b=>b.textContent.includes('sources/p.txt')).click());
  assert.equal(calls.at(-1)[1].sha256,'old-hash');
  act(()=>root.render(React.createElement(api.ResearchStageDeck,{...props,selectedStage:'ablation'})));
  assert.equal(document.querySelectorAll('.rs-stage-entry').length,17);
  assert.equal(document.querySelectorAll('.rs-stage-detail').length,1);
  assert.equal(document.querySelector('.rs-stage-detail').closest('article').querySelector('button[data-stage]').getAttribute('data-stage'),'ablation');
  assert.ok(document.querySelector('.rs-stage-toolbar button'));
  act(()=>[...document.querySelectorAll('button')].find(b=>b.textContent==='Ask about this step').click());
  assert.equal(calls.at(-1)[1],'ablation');
  act(()=>[...document.querySelectorAll('button')].find(b=>b.getAttribute('data-stage')==='seeds').click());
  assert.deepEqual(calls.at(-1),['select','seeds']);
  act(()=>root.render(React.createElement(api.ResearchPaperPanel,{...props,view:'Reviews'})));
  assert.match(document.body.textContent,/2/);assert.match(document.body.textContent,/8/);assert.doesNotMatch(document.body.textContent,/"score":10/);
  act(()=>root.unmount()); dom.window.close();
});
test('ablations render real component comparisons and owned receipts without another run results', () => {
  const {ResearchPaperPanel}=load(),dom=new JSDOM('<div id="root"></div>');
  globalThis.window=dom.window;globalThis.document=dom.window.document;globalThis.IS_REACT_ACT_ENVIRONMENT=true;
  const root=createRoot(document.getElementById('root'));
  const project={reviews:[{runId:'r',stage:'ablation',components:[{name:'Remove memory',removed:true}],componentComparisons:[{experimentId:'owned-receipt',improved:false}]},{runId:'new',stage:'ablation',rationale:'Other run secret'}],experiments:[{id:'owned-receipt',runId:'r',stage:'ablation',status:'failed',error:'Timeout'},{id:'foreign-receipt',runId:'new',stage:'ablation'}],stages:[{runId:'r',stage:'ablation_refinement',packet:{rationale:'Keep previous best',verdict:'Bad'}}]};
  act(()=>root.render(React.createElement(ResearchPaperPanel,{view:'Ablations',project,run:{id:'r',attempts:[]}})));
  assert.match(document.body.textContent,/Remove memory/);assert.match(document.body.textContent,/owned-receipt/);assert.match(document.body.textContent,/Timeout/);assert.match(document.body.textContent,/Keep previous best/);
  assert.doesNotMatch(document.body.textContent,/foreign-receipt|Other run secret/);
  act(()=>root.unmount());dom.window.close();
});
