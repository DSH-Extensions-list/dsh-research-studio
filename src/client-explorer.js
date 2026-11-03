/* Embedded inside the native client factory; React, h and label are host supplied. */
function ResearchExplorerIcon({name}) {
  const path = d => h('path', {d});
  const sheet = [path('M4 2h5l3 3v9H4z'),path('M9 2v3h3')];
  const shapes = {
    chevron:[path('m6 4 4 4-4 4')],
    folder:[path('M2 4.5A1.5 1.5 0 0 1 3.5 3H6l1.4 1.5h5.1A1.5 1.5 0 0 1 14 6v6.5H2z')],
    file:sheet,
    code:[...sheet,path('m7 8-1 1 1 1m2-2 1 1-1 1')],
    text:[...sheet,path('M6 8h4M6 10h4')],
    image:[...sheet,path('m5 12 2-3 2 2 1-1 1 2')],
    search:[h('circle',{cx:7,cy:7,r:4.5}),path('m10.5 10.5 3 3')],
    close:[path('m4 4 8 8M12 4l-8 8')],
    attach:[path('m6 10 4.5-4.5a2 2 0 0 1 2.8 2.8l-5.7 5.6a3 3 0 0 1-4.2-4.2L9 4.1a1 1 0 0 1 1.4 1.4L5.5 10.4')]
  };
  return h('svg',{className:'rs-tree-icon',width:15,height:15,viewBox:'0 0 16 16',fill:'none',stroke:'currentColor',strokeWidth:1.3,strokeLinecap:'round',strokeLinejoin:'round','aria-hidden':true},...(shapes[name] || shapes.file));
}
function ResearchExplorerDisclosure({name,initialOpen,forceOpen,className,children,count,current}) {
  const [open,setOpen] = React.useState(initialOpen);
  const expanded = forceOpen || open;
  const contentId = React.useId();
  return h('div',{className:`rs-tree-disclosure ${className || ''}`},
    h('button',{type:'button',className:`rs-tree-folder-toggle${current?' rs-tree-current':''}`,'aria-expanded':expanded,'aria-controls':contentId,onClick:()=>setOpen(!open),title:name},
      h('span',{className:`rs-tree-chevron${expanded?' rs-tree-expanded':''}`},h(ResearchExplorerIcon,{name:'chevron'})),
      h(ResearchExplorerIcon,{name:'folder'}),h('span',{className:'rs-tree-folder-name'},name),
      count != null && h('span',{className:'rs-tree-count'},count)),
    h('div',{id:contentId,className:'rs-tree-nested',hidden:!expanded},expanded ? children : null));
}
function ResearchExplorer({files=[],preview,selectedStage,onOpen=()=>{},onAttach=()=>{}}) {
  const [grouped,setGrouped] = React.useState(false);
  const [query,setQuery] = React.useState('');
  const filterRef = React.useRef(null);
  const search = query.trim().toLowerCase();
  const entries = Array.isArray(files) ? files.filter(file=>file && typeof file.path==='string' && file.path) : [];
  const matching = entries.filter(file=>!search || file.path.toLowerCase().includes(search));
  const versions = new Map();
  for (const file of entries) versions.set(file.path,(versions.get(file.path)||0)+1);
  const knownStages = ['protocol','limitations','seeds','baseline','subset','full','evolution','selection','ablation','ablation_refinement','meta_refinement','specification','draft','writing','review','rebuttal','meta_review','audit','reproduction','export'];
  const stageKey = file => knownStages.includes(file.stage) ? file.stage : 'registered';
  const identity = file => JSON.stringify([file.path,file.sha256 || '',file.runId || '']);
  const selectedIdentity = preview && !preview.error ? JSON.stringify([preview.path,preview.hash || preview.sha256 || '',preview.sourceRunId || preview.runId || '']) : null;
  const size = bytes => bytes < 1024 ? `${bytes} B` : bytes < 1048576 ? `${(bytes/1024).toFixed(1)} KB` : `${(bytes/1048576).toFixed(1)} MB`;
  const clear = () => {setQuery('');filterRef.current?.focus();};
  const buildTree = list => {
    const root = {folders:new Map(),files:[],current:false};
    for (const file of list) {
      let node = root;
      const parts = file.path.split('/').filter(Boolean);
      for (const part of parts.slice(0,-1)) {
        if (!node.folders.has(part)) node.folders.set(part,{folders:new Map(),files:[],current:false});
        node = node.folders.get(part);
        if (selectedStage && file.stage===selectedStage) node.current=true;
      }
      node.files.push(file);
    }
    return root;
  };
  const renderFile = (file,index) => {
    const filename = file.path.split('/').filter(Boolean).pop() || file.path;
    const selected = selectedIdentity===identity(file);
    const multiple = versions.get(file.path)>1;
    const versionLabel = `${file.sha256 ? file.sha256.slice(0,8) : 'Hash unrecorded'}${file.runId ? ` · ${file.runId}` : ''}${file.revision!=null ? ` · rev ${file.revision}` : ''}`;
    const title = `${file.path}${file.sha256 ? ` (${file.sha256})` : ''}${file.runId ? ` · run ${file.runId}` : ''}`;
    const icon = /\.(py|js|jsx|ts|tsx|sh|json|yaml|yml|ipynb|toml|csv)$/i.test(filename) ? 'code' : /\.(png|jpg|jpeg|webp|gif|svg)$/i.test(filename) ? 'image' : /\.(md|txt|pdf|tex|docx)$/i.test(filename) ? 'text' : 'file';
    return h('div',{className:`rs-tree-file${selected?' rs-tree-selected':''}`,key:`${identity(file)}:${index}`},
      h('button',{type:'button',className:'rs-tree-open',title,'aria-label':`Open evidence ${file.path}${file.sha256 ? ', version '+file.sha256 : ''}${file.runId ? ', run '+file.runId : ''}`,'aria-current':selected?'true':undefined,onClick:()=>onOpen(file)},
        h(ResearchExplorerIcon,{name:icon}),h('span',{className:'rs-tree-file-copy'},h('span',{className:'rs-file-name rs-tree-filename'},filename),multiple && h('span',{className:'rs-tree-version',title},versionLabel)),
        Number.isFinite(file.bytes) && file.bytes>=0 && h('span',{className:'rs-tree-size'},size(file.bytes))),
      h('button',{type:'button',className:'rs-tree-attach',title:`Attach ${title}`,'aria-label':`Attach ${file.path}${file.sha256 ? ', version '+file.sha256 : ''}${file.runId ? ', run '+file.runId : ''}`,onClick:()=>onAttach(file)},h(ResearchExplorerIcon,{name:'attach'})));
  };
  const renderTree = (node,prefix,depth=0) => h(React.Fragment,null,
    ...[...node.folders].sort(([a],[b])=>a.localeCompare(b)).map(([name,child])=>h(ResearchExplorerDisclosure,{key:`${prefix}/${name}`,name,initialOpen:depth===0 || child.current,forceOpen:!!search},renderTree(child,`${prefix}/${name}`,depth+1))),
    ...node.files.slice().sort((a,b)=>a.path.localeCompare(b.path)).map(renderFile));
  const groups = [...new Set(matching.map(stageKey))].sort((a,b)=>(a==='registered'?999:knownStages.indexOf(a))-(b==='registered'?999:knownStages.indexOf(b)));
  return h('section',{className:'rs-tree','aria-label':'Project file explorer'},
    h('div',{className:'rs-tree-controls'},
      h('div',{className:'rs-tree-heading'},h('strong',null,'File tree'),h('span',{className:'rs-tree-count'},entries.length)),
      h('label',{className:'rs-tree-toggle'},h('span',null,'Group by stage'),h('input',{type:'checkbox',checked:grouped,onChange:event=>setGrouped(event.target.checked)})),
      h('div',{className:'rs-tree-search'},h(ResearchExplorerIcon,{name:'search'}),h('input',{ref:filterRef,type:'search',value:query,placeholder:'Filter files','aria-label':'Filter files',onChange:event=>setQuery(event.target.value)}),query && h('button',{type:'button','aria-label':'Clear file filter',onClick:clear},h(ResearchExplorerIcon,{name:'close'})))),
    h('div',{className:'rs-tree-scroll'},!entries.length ? h('div',{className:'rs-tree-empty'},h('strong',null,'No registered files'),h('span',null,'Import sources or run a research stage to register project evidence.')) : !matching.length ? h('div',{className:'rs-tree-empty'},h('strong',null,'No matching files'),h('span',null,'Try a filename or folder path.'),h('button',{type:'button',onClick:clear},'Clear filter')) : grouped ? groups.map(stage=>{
      const stageFiles = matching.filter(file=>stageKey(file)===stage);
      const title = stage==='registered' ? 'Registered evidence' : label(stage).replace(/^./,value=>value.toUpperCase());
      return h(ResearchExplorerDisclosure,{key:stage,name:title,className:'rs-tree-stage',count:stageFiles.length,initialOpen:stage===selectedStage || stage==='registered',current:stage===selectedStage,forceOpen:!!search},renderTree(buildTree(stageFiles),stage));
    }) : renderTree(buildTree(matching),'project')),
    h('div',{className:'rs-tree-footer'},search ? `${matching.length} of ${entries.length} file versions` : `${entries.length} registered file ${entries.length===1?'version':'versions'}`));
}
const explorerCss = `
.rs-tree{display:flex;flex-direction:column;min-width:0;width:100%;min-height:0;color:var(--ink);background:var(--panel);font-size:12px;line-height:1.4}
.rs-tree *{box-sizing:border-box}.rs-tree .rs-tree-icon{display:block;flex:none}.rs-tree .rs-tree-controls{padding:12px 5px 10px}.rs-tree .rs-tree-heading{display:flex;align-items:center;justify-content:space-between;margin:0 3px 12px}.rs-tree .rs-tree-heading strong{font-weight:650}.rs-tree .rs-tree-count{font-size:11px;color:var(--caption);font-variant-numeric:tabular-nums}.rs-tree .rs-tree-toggle{display:flex;align-items:center;justify-content:space-between;gap:8px;margin:0 3px 10px;color:var(--muted);cursor:pointer}.rs-tree .rs-tree-toggle input{width:14px;height:14px;margin:0;accent-color:var(--accent)}
.rs-tree .rs-tree-search{display:flex;align-items:center;gap:7px;min-width:0;padding:3px 7px;border:1px solid var(--line);border-radius:8px;background:var(--raised);color:var(--caption)}.rs-tree .rs-tree-search:focus-within{outline:2px solid var(--accent);outline-offset:1px}.rs-tree .rs-tree-search input{width:100%;min-width:0;padding:3px 0;border:0;background:transparent;border-radius:0;outline:none;color:var(--ink);font:inherit}.rs-tree .rs-tree-search input::-webkit-search-cancel-button{display:none}.rs-tree .rs-tree-search button{padding:2px;border:0;background:transparent;display:grid;place-items:center;color:var(--muted)}
.rs-tree .rs-tree-scroll{flex:1;min-height:0;overflow:auto;padding:0 0 12px}.rs-tree .rs-tree-folder-toggle{display:flex;align-items:center;gap:5px;width:100%;min-width:0;text-align:left;border:0;border-radius:8px;padding:5px;color:var(--muted);background:transparent;cursor:pointer;font:inherit}.rs-tree .rs-tree-folder-toggle:hover,.rs-tree .rs-tree-file:hover,.rs-tree .rs-tree-file:focus-within{background:var(--raised)}.rs-tree .rs-tree-folder-name{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.rs-tree .rs-tree-chevron{display:block;color:var(--caption)}.rs-tree .rs-tree-expanded{transform:rotate(90deg)}.rs-tree .rs-tree-nested{padding-left:12px}.rs-tree .rs-tree-nested[hidden]{display:none}.rs-tree .rs-tree-stage>.rs-tree-folder-toggle{font-weight:600}.rs-tree .rs-tree-current{color:var(--ink);box-shadow:inset 2px 0 var(--accent)}
.rs-tree .rs-tree-file{display:flex;align-items:center;min-width:0;border-radius:8px;margin:1px 0}.rs-tree .rs-tree-open{display:flex;align-items:center;gap:7px;min-width:0;flex:1;text-align:left;padding:5px 3px 5px 20px;border:0;border-radius:8px;background:transparent;color:var(--muted);cursor:pointer;font:inherit}.rs-tree .rs-tree-file-copy{display:flex;flex:1;flex-direction:column;min-width:0}.rs-tree .rs-tree-filename,.rs-tree .rs-tree-version{display:block;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.rs-tree .rs-tree-version{font-size:10px;color:var(--caption)}.rs-tree .rs-tree-size{font-size:10px;flex:none;color:var(--caption);font-variant-numeric:tabular-nums}.rs-tree .rs-tree-selected{background:color-mix(in srgb,var(--accent) 16%,var(--panel))}.rs-tree .rs-tree-selected .rs-tree-open{color:var(--ink)}.rs-tree .rs-tree-selected .rs-tree-open>.rs-tree-icon{color:var(--accent)}.rs-tree .rs-tree-attach{display:grid;place-items:center;flex:none;width:26px;min-height:28px;padding:4px;border:0;border-radius:8px;background:transparent;color:var(--caption);cursor:pointer}.rs-tree .rs-tree-attach:hover{background:var(--raised);color:var(--ink)}
.rs-tree button:focus-visible,.rs-tree input:focus-visible{outline:2px solid var(--accent);outline-offset:-2px}.rs-tree .rs-tree-empty{display:flex;flex-direction:column;gap:6px;padding:20px 8px;color:var(--caption)}.rs-tree .rs-tree-empty strong{color:var(--muted)}.rs-tree .rs-tree-empty button{align-self:flex-start;color:var(--accent);background:transparent;border:0;padding:3px 0}.rs-tree .rs-tree-footer{padding:9px 8px;border-top:1px solid var(--line);font-size:10px;color:var(--caption)}
`;
