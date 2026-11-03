import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import React, { act } from 'react';
let Simulate;
import { JSDOM } from 'jsdom';

const load = () => new Function('React', 'h', 'label', `${fs.readFileSync(new URL('../src/client-explorer.js', import.meta.url), 'utf8')}\nreturn {ResearchExplorer, explorerCss};`)(React, React.createElement, value => String(value).replaceAll('_', ' '));
async function mount(t, props) {
  const dom = new JSDOM('<div id="root"></div>');
  globalThis.window = dom.window;
  globalThis.document = dom.window.document;
  globalThis.IS_REACT_ACT_ENVIRONMENT = true;
  const { createRoot } = await import('react-dom/client');
  ({ Simulate } = await import('react-dom/test-utils'));
  const root = createRoot(document.getElementById('root'));
  const { ResearchExplorer } = load();
  const render = async p => act(async () => root.render(React.createElement(ResearchExplorer, p)));
  await render(props);
  t.after(async () => { await act(async () => root.unmount()); dom.window.close(); });
  return { container: document.getElementById('root'), render };
}
const click = async element => { assert.ok(element, 'click target exists'); await act(async () => element.click()); };
const change = async (element, value) => act(async () => Simulate.change(element, {target: {value}}));
const files = [
  {path:'experiments/deep/result.json', stage:'full', sha256:'aaaaaaaaaa', runId:'r1', bytes:1024},
  {path:'experiments/deep/result.json', stage:'full', sha256:'bbbbbbbbbb', runId:'r2'},
  {path:'sources/paper.md', stage:'protocol', sha256:'cccccccccc', runId:'r1', bytes:0},
  {path:'unassigned.txt', stage:'unfamiliar', sha256:'dddddddddd'},
];

test('folder hierarchy preserves every historical version and exact callback identity', async t => {
  const opened=[], attached=[];
  const {container:c} = await mount(t, {files, selectedStage:'full', preview:{path:files[1].path,hash:files[1].sha256,sourceRunId:'r2'},onOpen:f=>opened.push(f),onAttach:f=>attached.push(f)});
  assert.equal(c.querySelector('[role="tree"]'), null);
  assert.equal(c.querySelector('input[type="checkbox"]').checked, false);
  assert.ok([...c.querySelectorAll('.rs-tree-folder-toggle')].some(x=>x.textContent==='deep'));
  const rows=[...c.querySelectorAll('.rs-tree-file')].filter(x=>x.textContent.includes('result.json'));
  assert.equal(rows.length,2);
  assert.equal(c.querySelectorAll('[aria-current="true"]').length,1);
  assert.ok(rows[1].querySelector('[aria-current="true"]'));
  assert.match(rows[0].textContent,/1.0 KB/);
  assert.doesNotMatch(rows[1].textContent,/\b(?:B|KB|MB)\b/);
  assert.match(rows[0].textContent,/aaaaaaaa/);
  assert.match(rows[1].textContent,/r2/);
  await click(rows[0].querySelector('.rs-tree-open'));
  await click(rows[1].querySelector('.rs-tree-attach'));
  assert.equal(opened[0],files[0]);
  assert.equal(attached[0],files[1]);
  const folder=[...c.querySelectorAll('.rs-tree-folder-toggle')].find(x=>x.textContent==='experiments');
  await click(folder);
  assert.equal(folder.getAttribute('aria-expanded'),'false');
  assert.equal(c.querySelectorAll('.rs-tree-file').length,2);
  await click(folder);
  assert.equal(c.querySelectorAll('.rs-tree-file').length,4);
});

test('stage grouping, path filtering and clearing expose real evidence',async t=>{
  const {container:c}=await mount(t,{files,selectedStage:'full'});
  await click(c.querySelector('input[type="checkbox"]'));
  assert.match(c.textContent,/Registered evidence/);
  assert.match(c.textContent,/Full/);
  const input=c.querySelector('input[type="search"]');
  await change(input,'SOURCES/paper');
  assert.equal(c.querySelectorAll('.rs-tree-file').length,1);
  assert.match(c.textContent,/paper.md/);
  assert.match(c.textContent,/0 B/);
  await change(input,'nonexistent');
  assert.match(c.textContent,/No matching files/);
  await click(c.querySelector('[aria-label="Clear file filter"]'));
  assert.equal(input.value,'');
  assert.equal(document.activeElement,input);
});

test('empty registration explains next step without fabricated files or bytes',async t=>{
  const {container:c,render}=await mount(t,{files:[]});
  assert.match(c.textContent,/No registered files/);
  assert.match(c.textContent,/Import/);
  assert.equal(c.querySelector('.rs-tree-file'),null);
  await render({files:[files[1]],preview:{path:files[1].path,hash:'aaaaaaaaaa',sourceRunId:'r2'}});
  assert.equal(c.querySelector('[aria-current="true"]'),null);
  assert.doesNotMatch(c.textContent,/0 B/);
});

test('same content in different runs remains distinct and ambiguous preview never claims a version',async t=>{
  const first={path:'result.txt',sha256:'same-hash',runId:'first',stage:'draft'};
  const second={...first,runId:'second'};
  const attached=[];
  const {container:c,render}=await mount(t,{files:[first,second],preview:{path:first.path,hash:first.sha256},onAttach:f=>attached.push(f)});
  assert.equal(c.querySelectorAll('.rs-tree-file').length,2);
  assert.equal(c.querySelector('[aria-current="true"]'),null);
  await click(c.querySelectorAll('.rs-tree-attach')[1]);
  assert.equal(attached[0],second);
  await render({files:[first,second],preview:{path:first.path,hash:first.sha256,sourceRunId:'first'}});
  assert.equal(c.querySelectorAll('[aria-current="true"]').length,1);
  assert.ok(c.querySelectorAll('.rs-tree-file')[0].querySelector('[aria-current="true"]'));
  await click(c.querySelector('input[type="checkbox"]'));
  assert.match(c.textContent,/Draft/);
  assert.doesNotMatch(c.textContent,/Registered evidence/);
});
