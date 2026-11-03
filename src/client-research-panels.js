// Embedded inside the native client factory; all records come from its project snapshot.
const RESEARCH_STAGE_DEFS = [
  ['protocol','Protocol','Setup'],['limitations','Limitations','Literature'],['seeds','Seed ideas','Literature'],
  ['baseline','Baseline','Experiments'],['subset','Subset trials','Experiments'],['full','Full benchmarks','Experiments'],
  ['evolution','Evolution','Ideas'],['selection','Selection','Ideas'],['ablation','Ablation','Ablations'],
  ['ablation_refinement','Ablation refinement','Ablations'],['draft','Draft','Manuscript'],['review','Peer review','Reviews'],
  ['rebuttal','Rebuttal','Reviews'],['meta_review','Meta-review','Reviews'],['meta_refinement','Meta refinement','Reviews'],
  ['audit','Integrity audit','Audits'],['complete','Complete','Exports'],
].map(([id,label,section])=>({id,label,section}));
const researchPanelCss = `
.rs-stage-deck{margin:16px 0 26px}.rs-stage-track{display:flex;flex-direction:column;position:relative;gap:0;border:1px solid var(--line);border-radius:12px;overflow:hidden;background:var(--panel)}.rs-stage-entry{position:relative;border-bottom:1px solid var(--line)}.rs-stage-entry:last-child{border-bottom:0}.rs-stage-entry::before{content:'';position:absolute;left:25px;top:32px;bottom:-8px;border-left:1px solid var(--line);z-index:0}.rs-stage-entry:last-child::before{display:none}.rs-stage-toolbar{position:sticky;top:0;z-index:2;display:flex;align-items:center;justify-content:space-between;gap:12px;background:var(--bg);padding:8px 0 12px}.rs-stage-toolbar strong{font-size:13px}.rs-stage-toolbar button{font-size:12px}.rs .rs-stage-card{display:flex;align-items:center;text-align:left;gap:12px;min-height:40px;width:100%;padding:8px 14px;background:var(--panel);border:0;border-radius:0;position:relative;font-size:12px}.rs .rs-stage-card[aria-pressed=true]{background:var(--raised);box-shadow:inset 2px 0 var(--accent)}.rs-stage-number{font-size:10px;color:var(--caption);letter-spacing:.08em;min-width:22px;position:relative;background:var(--panel);z-index:1;text-align:center}.rs-stage-name{font-size:12px;font-weight:600}.rs-stage-state{font-size:11px;color:var(--muted);margin-left:auto}.rs-stage-card[data-state=Failed]{border-style:dashed}.rs-stage-detail{position:relative;background:var(--panel);padding:4px 18px 16px 48px;font-size:12px}.rs-stage-detail h3{margin:0}.rs-stage-context{font-size:11px;color:var(--caption);overflow-wrap:anywhere}.rs-stage-actions,.rs-paper-actions{display:flex;flex-wrap:wrap;gap:6px;margin-top:10px}.rs-paper-header{display:flex;justify-content:space-between;gap:12px;align-items:flex-start}.rs-paper-stack{display:grid;gap:10px;margin:12px 0 24px}.rs-paper-card{padding:16px;border:1px solid var(--line);border-radius:8px;background:var(--panel);min-width:0}.rs-paper-card h3{margin:0 0 6px}.rs-paper-card p{margin:6px 0}.rs-paper-meta{font-size:11px;color:var(--caption);overflow-wrap:anywhere}.rs-paper-excerpt{margin:12px 0;padding-left:12px;border-left:1px solid var(--accent);white-space:pre-wrap;color:var(--muted)}.rs-paper-empty{padding:16px;border:1px dashed var(--line);border-radius:8px;color:var(--caption);margin:10px 0}.rs .rs-paper-file{text-align:left;overflow-wrap:anywhere;max-width:100%;font-size:11px}.rs-stage-detail details,.rs-paper-card details{margin-top:10px}.rs-paper-heading{margin-top:20px!important}@media(max-width:600px){.rs-stage-toolbar{flex-wrap:wrap}.rs .rs-stage-card{padding:8px 10px;gap:8px}.rs-stage-detail{padding-left:40px}.rs-paper-header{display:block}}`;
function researchRunRecords(project,run,key) {
  return run ? asArray(project?.[key]).filter(item=>item.runId===run.id) : [];
}
function deriveStageState(project,run,stageId) {
  if (!run) return 'Not started';
  if (stageId==='complete' && run.status==='completed_unverified') return 'Completed (unverified)';
  if (stageId==='complete' && ['complete','completed','succeeded'].includes(run.status)) return 'Completed';
  const attempt=asArray(run.attempts).filter(a=>a.stage===stageId).at(-1);
  const names={complete:'Completed',completed:'Completed',succeeded:'Completed',failed:'Failed',execution_error:'Failed',error:'Failed',cancelled:'Cancelled',canceled:'Cancelled',running:'Running',paused:'Paused',checkpointed:'Checkpointed',interrupted:'Interrupted',pending:'Pending',queued:'Queued'};
  if (attempt) return names[attempt.status] ?? 'Unknown';
  if (researchRunRecords(project,run,'stages').some(s=>s.stage===stageId && (!s.status || ['complete','completed','succeeded'].includes(s.status)))) return 'Completed';
  if (run.stage===stageId) return ({running:'Running',paused:'Paused',cancelled:'Cancelled',failed:'Failed',execution_error:'Failed',pausing:'Pausing',waiting_for_checkpoint:'Waiting for checkpoint'})[run.status] ?? 'Unknown';
  return 'Pending';
}
function researchFiles(project,run,stage) {
  const seen=new Set();
  return [...asArray(project?.fileVersions),...asArray(project?.files)].filter(f=>{
    if(f.stage!==stage || (f.runId!=null && f.runId!==run?.id)) return false;
    const key=JSON.stringify([f.path,f.sha256,f.runId,f.stage]);
    if(seen.has(key)) return false; seen.add(key);return true;
  });
}
function researchFileFor(project,run,path,sha256) {
  const sharedSource=sha256 && asArray(project?.sources).some(s=>s.runId==null && s.artifact===path && s.sha256===sha256);
  const all=[...asArray(project?.fileVersions),...asArray(project?.files)].filter(f=>f.path===path && (sharedSource || f.runId==null || f.runId===run?.id) && (!sha256 || f.sha256===sha256));
  return all.find(f=>f.runId===run?.id) ?? all.at(-1);
}
function ResearchFileButton({file,onOpen}) {
  return h('button',{type:'button',className:'rs-paper-file',onClick:()=>onOpen?.(file),title:[file.path,file.sha256,file.runId ?? 'Shared project file'].filter(Boolean).join(' · ')},file.path, file.sha256 ? ` · ${file.sha256.slice(0,12)}` : '',file.runId==null ? ' · Shared' : '');
}
function ResearchStageDeck({project,run,runId,selectedStage,onSelect,onAsk,onOpen}) {
  const stageId=RESEARCH_STAGE_DEFS.some(s=>s.id===selectedStage) ? selectedStage : run?.stage ?? 'protocol';
  const definition=RESEARCH_STAGE_DEFS.find(s=>s.id===stageId) ?? {id:stageId,label:label(stageId)};
  const stageRef=React.useRef(null);
  React.useEffect(()=>{stageRef.current?.querySelector('[aria-pressed="true"]')?.scrollIntoView?.({block:'nearest'});},[stageId,runId]);
  const attempts=asArray(run?.attempts).filter(a=>a.stage===stageId);
  const records=researchRunRecords(project,run,'stages').filter(s=>s.stage===stageId);
  const files=researchFiles(project,run,stageId);
  const state=deriveStageState(project,run,stageId);
  const detail=h('div',{className:'rs-stage-detail'},
      h('p',{className:'rs-stage-context'},`Run: ${run?.id || runId || 'Not started'} · Current step: ${run ? label(run.stage ?? 'unknown') : 'Not started'}`),
      h('p',null,`${attempts.length} saved attempt${attempts.length===1?'':'s'} · ${records.length} accepted record${records.length===1?'':'s'} · ${files.length} registered file${files.length===1?'':'s'}`),
      !attempts.length && !records.length ? h('p',{className:'rs-paper-meta'},'No attempt or accepted record saved for this step in the selected run.') : null,
      ...records.map((record,i)=>h('details',{key:record.id ?? `record-${i}`},h('summary',null,`Accepted record ${i+1}${record.at ? ` · ${record.at}` : ''}`),h(Record,{value:record.packet ?? record}),h(Advanced,{value:record}))),
      ...attempts.map((attempt,i)=>h('details',{key:attempt.id ?? `attempt-${i}`},h('summary',null,`Attempt ${i+1} · ${label(attempt.status ?? 'unknown')}${attempt.startedAt ? ` · ${attempt.startedAt}` : ''}`),h(Record,{value:attempt}))),
      files.length ? h('div',{className:'rs-stage-actions'},...files.map((file,i)=>h(ResearchFileButton,{key:i,file,onOpen}))) : null);
  return h('section',{className:'rs-stage-deck',ref:stageRef,'aria-label':'Research workflow'},
    h('div',{className:'rs-stage-toolbar'},h('strong',null,definition.label,h('span',{className:'rs-paper-meta'},` · ${state}`)),h('button',{type:'button',onClick:()=>onAsk?.(stageId,`Explain the saved evidence and next requirements for ${definition.label} in this run.`)},'Ask about this step')),
    h('div',{className:'rs-stage-track'},...RESEARCH_STAGE_DEFS.map((s,index)=>h('article',{key:s.id,className:'rs-stage-entry'+(stageId===s.id?' selected':'')},h('button',{type:'button',className:'rs-stage-card','data-stage':s.id,'data-state':deriveStageState(project,run,s.id),'aria-pressed':stageId===s.id,onClick:()=>onSelect?.(s.id)},h('span',{className:'rs-stage-number'},String(index+1).padStart(2,'0')),h('span',{className:'rs-stage-name'},s.label),h('span',{className:'rs-stage-state'},deriveStageState(project,run,s.id))),stageId===s.id ? detail : null))));
}
function ResearchPaperPanel({view,project,run,runId,onSelect,onAsk,onOpen}) {
  const stages=researchRunRecords(project,run,'stages');
  const reviews=researchRunRecords(project,run,'reviews');
  const ask=(stage,question)=>h('button',{type:'button',onClick:()=>onAsk?.(stage,question)},'Ask about evidence');
  const empty=(stage,message)=>h('div',{className:'rs-paper-empty'},message,h('div',{className:'rs-paper-actions'},ask(stage,`What evidence is recorded or still needed for ${label(stage)} in this selected run?`)));
  const fileLink=(path,sha256)=>{const file=researchFileFor(project,run,path,sha256);return file ? h(ResearchFileButton,{file,onOpen}) : null;};
  const card=(record,index,title,stage)=>h('article',{key:record.id ?? `${stage}-${index}`,className:'rs-paper-card'},h('h3',null,title),h('div',{className:'rs-paper-meta'},`Selected run · ${label(record.stage ?? stage)}`),h(Record,{value:record.packet ?? record}),h('div',{className:'rs-paper-actions'},h('button',{type:'button',onClick:()=>onSelect?.(record.stage ?? stage)},'View step'),ask(record.stage ?? stage,`Explain this ${title} record and its supporting evidence.`)));
  const section=(title,items,stage)=>h(React.Fragment,null,h('h2',{className:'rs-paper-heading'},title),items.length ? h('div',{className:'rs-paper-stack'},...items.map((r,i)=>card(r,i,`${title} ${i+1}`,stage))) : empty(stage,`No ${title.toLowerCase()} saved for this run.`));
  let contents;
  if(view==='Literature') {
    const scopedLimits=stages.filter(s=>s.stage==='limitations').flatMap(s=>asArray(s.packet?.limitations));
    const limits=scopedLimits.length ? scopedLimits : researchRunRecords(project,run,'limitations');
    const sources=asArray(project?.sources).filter(s=>s.runId==null || s.runId===run?.id);
    const critiques=asArray(run?.attempts).filter(a=>['limitations','seeds'].includes(a.stage));
    contents=h(React.Fragment,null,h('h2',null,'Imported sources'),sources.length ? h('div',{className:'rs-paper-stack'},...sources.map((source,i)=>h('article',{key:source.id ?? i,className:'rs-paper-card'},h('h3',null,source.title ?? source.artifact),h('div',{className:'rs-paper-meta'},source.runId==null ? 'Shared project source · imported evidence' : 'Selected run source'),h('p',null,`Extraction: ${label(source.extraction?.status ?? 'not recorded')} · Prerequisites: ${label(source.prerequisites ?? 'unverified')}`),h('div',{className:'rs-paper-meta'},source.sha256 ?? 'Hash not recorded'),fileLink(source.artifact,source.sha256),h(Advanced,{value:source})))) : empty('limitations','No imported sources registered.'),
      h('h2',null,'Source-grounded limitations'),limits.length ? h('div',{className:'rs-paper-stack'},...limits.map((limit,i)=>h('article',{className:'rs-paper-card',key:limit.id ?? i},h('h3',null,limit.id ?? `Limitation ${i+1}`),h('p',null,limit.text),h('span',{className:'rs-status'},limit.verified===true ? 'Verification recorded' : 'Unverified'),limit.excerpt ? h('blockquote',{className:'rs-paper-excerpt'},limit.excerpt) : null,fileLink(limit.source),h(Advanced,{value:limit})))) : empty('limitations','No limitations recorded for the selected run.'),section('Limitation and seed critique traces',critiques,'limitations'));
  } else if(view==='Ablations') {
    const packets=[...reviews.filter(r=>['ablation','ablation_refinement'].includes(r.stage)),...researchRunRecords(project,run,'ablations')];
    const refinements=stages.filter(s=>['ablation_refinement','meta_refinement'].includes(s.stage));
    const experiments=researchRunRecords(project,run,'experiments').filter(e=>['ablation','ablation_refinement'].includes(e.stage));
    contents=h(React.Fragment,null,section('Component comparisons',packets,'ablation'),section('Ablation experiment receipts',experiments,'ablation'),section('Method refinement traces',refinements,'ablation_refinement'),run?.ablationDecision ? section('Ablation decision',[run.ablationDecision],'ablation') : null);
  } else if(view==='Reviews') {
    const policy=run?.policy ?? project?.policy ?? {};
    const bounds=[['Maximum review rounds',policy.maxReviewRounds],['Review score threshold',policy.reviewAcceptScore],['Maximum meta refinements',policy.maxMetaRefinements]].filter(([,v])=>v!=null);
    contents=h(React.Fragment,null,h('div',{className:'rs-paper-card'},h('h3',null,'Configured review bounds'),h('p',null,run?.policy ? 'Selected run policy. These are configured limits, not review results.' : 'Shared project policy. These are configured limits, not review results.'),...bounds.map(([key,value])=>h('p',{key},`${key}: ${value}`)),!bounds.length ? h('p',null,'No review bounds recorded.') : null),section('Peer reviews',reviews.filter(r=>r.stage==='review'),'review'),section('Rebuttal changes',reviews.filter(r=>r.stage==='rebuttal'),'rebuttal'),section('Meta-review decisions',reviews.filter(r=>r.stage==='meta_review'),'meta_review'),section('Meta refinement comparisons',stages.filter(s=>s.stage==='meta_refinement'),'meta_refinement'),section('Review worker traces',asArray(run?.attempts).filter(a=>['review','rebuttal','meta_review','meta_refinement'].includes(a.stage)),'review'));
  } else contents=empty(run?.stage ?? 'protocol','No paper panel is registered for this view.');
  return h('section',{className:'rs-paper-panel','aria-label':`${view} evidence`},h('div',{className:'rs-paper-header'},h('h1',null,view),h('span',{className:'rs-paper-meta'},`Run: ${run?.id || runId || 'Not started'}`)),contents);
}
