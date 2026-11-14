/* Native Research Studio client. The host module loader supplies React. */
window.__ModuleLoader__.load({
  id: "dsh-research-studio",
  factory(require) {
    const React = require("react");
    const h = React.createElement;
    const { useState, useEffect, useRef } = React;
    const id = () =>
      globalThis.crypto?.randomUUID?.() ||
      `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    const asArray = (value) => (Array.isArray(value) ? value : []);
    const evidenceFiles = (project) => [
      ...new Map(
        [...asArray(project?.fileVersions), ...asArray(project?.files)].map(
          (file) => [
            `${file.path}:${file.sha256 || ""}:${file.runId || ""}`,
            file,
          ],
        ),
      ).values(),
    ];
    const label = (value) => String(value ?? "").replaceAll("_", " ");
    async function api(operation, data = {}) {
      const response = await fetch("/research-studio/api", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ operation, ...data }),
      });
      const result = await response.json();
      if (!response.ok || !result.ok) {
        const e = new Error(
          result.error?.message || `Request failed (${response.status})`,
        );
        e.code = result.error?.code;
        throw e;
      }
      return result.value;
    }
    function currentResearch(ctx) {
      const snapshot = ctx.sessions?.list?.getSnapshot?.();
      for (const [key, row] of Object.entries(snapshot?.byId || {})) {
        const projection = snapshot?.projectionsBySession?.[key];
        if (row.retainedBy?.mainView > 0 &&
            projection?.state !== "migration-required" &&
            projection?.values?.agentPreset === "research")
          return { id: row.id || key, cwd: projection.values.cwd || row.cwd || "" };
      }
      return null;
    }
    // Catalog rows expose summary projections only. Read the selected Session's
    // full projection baseline passively, without retaining or opening history.
    function observeResearch(ctx, listener) {
      let requested = null;
      const check = () => {
        const snapshot = ctx.sessions?.list?.getSnapshot?.();
        const selected = Object.entries(snapshot?.byId || {}).find(([, row]) => row.retainedBy?.mainView > 0);
        const key = selected?.[0] || null;
        const projection = snapshot?.projectionsBySession?.[key];
        if (key !== requested) {
          requested = key;
          if (key && projection?.values?.agentPreset === undefined &&
              (!projection || projection.state === "idle"))
            Promise.resolve(ctx.sessions?.refreshProjections?.(key)).catch(() => {});
        }
        listener();
      };
      const unsubscribe = ctx.sessions?.list?.subscribe?.(check) || (() => {});
      check();
      return unsubscribe;
    }
    function RichText({ text, open }) {
      const parts = [];
      const re = /\[([^\]]+)\]\((research:[^\s)]+|https?:\/\/[^\s)]+)\)/g;
      let at = 0,
        m;
      const str = String(text ?? "");
      while ((m = re.exec(str))) {
        parts.push(str.slice(at, m.index));
        if (m[2].startsWith("research:")) {
          const target = m[2].slice(9);
          const [pathQuery, fragment] = target.split("#");
          const q = pathQuery.indexOf("?");
          const encoded = q < 0 ? pathQuery : pathQuery.slice(0, q);
          let path;
          try {
            path = encoded.split("/").map(decodeURIComponent).join("/");
          } catch {
            path = encoded;
          }
          const hash =
            q < 0
              ? undefined
              : new URLSearchParams(pathQuery.slice(q + 1)).get("hash") ||
                undefined;
          parts.push(
            h(
              "button",
              {
                className: "rs-link",
                key: m.index,
                onClick: () => open(path, hash, fragment),
              },
              m[1],
            ),
          );
        } else
          parts.push(
            h(
              "a",
              {
                key: m.index,
                href: m[2],
                target: "_blank",
                rel: "noopener noreferrer",
              },
              m[1],
            ),
          );
        at = re.lastIndex;
      }
      parts.push(str.slice(at));
      return h("div", { className: "rs-rich" }, parts);
    }
    const css = `
.rs{--radius-control:var(--dsw-radius-sm,8px);--radius-card:var(--dsw-radius-md,12px);--radius-pane:var(--dsw-radius-lg,16px);--bg:var(--dsw-alias-bg-base,#151517);--panel:var(--dsw-specific-sidebar-fill,#1b1b1c);--raised:var(--dsw-alias-bg-layer-1,#232324);--raised2:var(--dsw-alias-bg-layer-2,#2c2c2e);--line:var(--dsw-alias-border-l2,#ffffff1f);--line-soft:var(--dsw-alias-border-l1,#ffffff0f);--ink:var(--dsw-alias-label-primary,#f9fafb);--muted:var(--dsw-alias-label-secondary,#cfd3d6);--caption:var(--dsw-alias-label-caption,#81858c);--accent:var(--dsw-alias-link,#7aaaff);color:var(--ink);background:var(--bg);height:100%;min-height:0;display:flex;flex-direction:column;font:13px/1.5 var(--dsh-font-family-text-default,system-ui,sans-serif)}
.rs *{box-sizing:border-box}.rs button,.rs input,.rs textarea,.rs select{font:inherit;color:inherit}.rs button,.rs select,.rs input,.rs textarea{background:var(--raised);border:1px solid var(--line);border-radius:var(--radius-control)}.rs button{cursor:pointer;padding:6px 10px;transition:background 140ms,border-color 140ms}.rs button:hover{background:var(--raised2)}.rs :focus-visible{outline:2px solid var(--accent);outline-offset:2px}.rs button:disabled{opacity:.45;cursor:not-allowed}.rs input,.rs textarea,.rs select{padding:7px 8px;min-width:0}.rs textarea{resize:vertical}.rs a,.rs-link{color:var(--accent)}.rs .rs-link{color:var(--accent);display:inline;padding:0;border:0;background:none;text-decoration:underline}.rs-head{display:flex;align-items:center;gap:8px;min-height:42px;padding:4px 12px;border-bottom:1px solid var(--line-soft);background:var(--panel)}.rs-brand{font-weight:650;font-size:14px;white-space:nowrap}.rs-brand span{color:var(--accent)}.rs-spacer{flex:1}.rs-small{font-size:12px;color:var(--caption)}.rs-body{display:grid;grid-template-columns:240px minmax(0,1fr) var(--chat-width,390px);min-height:0;flex:1;gap:8px;padding:8px;background:var(--panel)}.rs[data-chat-open=false] .rs-body{grid-template-columns:240px minmax(0,1fr)}.rs[data-chat-open=false] .rs-chat{display:none}.rs-rail,.rs-main,.rs-chat{min-width:0;min-height:0;overflow:auto}.rs-rail{border:1px solid var(--line-soft);border-radius:var(--radius-pane);padding:12px 8px 24px;background:var(--panel)}.rs-rail-project{display:grid;gap:8px;padding:0 4px 12px}.rs-rail-project select,.rs-rail-project button{width:100%;text-align:left}.rs-rail-title{font-weight:650;padding:16px 8px 6px}.rs-rail button.rs-nav,.rs-rail button.rs-file{display:block;width:100%;text-align:left;background:transparent;border-color:transparent;margin:0;padding:7px 8px;line-height:1.25;border-radius:var(--radius-control)}.rs-rail button[aria-current=true],.rs-rail button.rs-nav:hover,.rs-rail button.rs-file:hover{background:var(--raised2);color:var(--ink)}.rs-rail button[aria-current=true]{box-shadow:inset 2px 0 var(--accent)}.rs details{margin:6px 0}.rs summary{cursor:pointer;color:var(--muted);padding:5px 0}.rs-rail summary{padding:5px 8px}.rs-file{font-size:12px;padding-left:20px!important;overflow:hidden}.rs-file-name{display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.rs-file-context{display:block;color:var(--caption);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-size:11px}.rs-main{padding:24px 32px 64px;border:1px solid var(--line-soft);border-radius:var(--radius-pane);background:var(--bg)}.rs-main-inner{max-width:1080px;margin:0 auto}.rs h1{font-size:20px;line-height:1.3;margin:6px 0 12px;font-weight:650}.rs-question{font-size:17px;line-height:1.5;margin:4px 0 12px;max-width:78ch;color:var(--ink)!important}.rs h2{font-size:15px;margin:28px 0 10px;font-weight:650}.rs h3{font-size:14px;margin:0 0 6px}.rs p{color:var(--muted);max-width:90ch}.rs-status{display:inline-block;border:1px solid var(--line);border-radius:4px;padding:2px 7px;color:var(--muted);font-size:12px}.rs-rule{border:0;border-top:1px solid var(--line-soft);margin:18px 0}.rs-box{padding:12px 0;border:0;border-bottom:1px solid var(--line-soft);margin:0}.rs-box p{margin:6px 0}.rs-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:0;border-top:1px solid var(--line-soft);border-bottom:1px solid var(--line-soft)}.rs-metric,.rs-grid>div{padding:10px 12px 10px 0;min-width:0}.rs-metric strong,.rs-grid strong{display:block;overflow-wrap:anywhere}.rs-row{display:flex;align-items:center;gap:8px;flex-wrap:wrap}.rs-primary{background:var(--dsw-alias-button-contrast-fill,#f9fafb)!important;color:var(--dsw-alias-label-primary-foreground,#0f1115)!important;border-color:transparent!important;font-weight:650}.rs-warn{padding:12px;border:1px solid var(--line);border-left:3px solid var(--accent);background:var(--raised);margin:12px 0}.rs-error{padding:10px 16px;background:var(--raised2);border-bottom:1px solid var(--line);color:var(--ink)}.rs-chat{display:flex;flex-direction:column;border:1px solid var(--line-soft);border-radius:var(--radius-pane);overflow:hidden;background:var(--bg)}.rs-chat-head{padding:10px 16px;border-bottom:1px solid var(--line-soft)}.rs-chat-head strong{font-size:14px}.rs-chat-head details{margin:0}.rs-chat-head summary{font-size:12px}.rs-messages{flex:1;overflow:auto;padding:16px}.rs-message{margin:0 0 20px;max-width:100%}.rs-message>strong{display:block;font-size:12px;color:var(--caption);margin-bottom:4px}.rs-message.user{background:var(--dsw-specific-bubble,#2c2c2e);padding:8px 12px;border-radius:8px;margin-left:auto;width:fit-content;max-width:90%;border-radius:var(--radius-card)}.rs-rich{white-space:pre-wrap;overflow-wrap:anywhere;line-height:1.6;font-size:14px}.rs-compose{padding:12px;border-top:1px solid var(--line-soft)}.rs-compose textarea{width:100%;min-height:76px;background:var(--raised);resize:vertical;border-radius:var(--radius-card);padding:12px}.rs-compose .rs-row{justify-content:space-between;margin-top:8px}.rs-compose .rs-small{min-width:0;flex:1;overflow-wrap:anywhere}.rs-source-identity{font-size:12px;color:var(--muted);overflow-wrap:anywhere;margin:8px 0}.rs-preview strong{overflow-wrap:anywhere}.rs-empty{padding:20px 0;color:var(--caption)}.rs-form{display:grid;gap:12px;max-width:600px}.rs-form label{display:grid;gap:5px}.rs-pre{white-space:pre-wrap;overflow-wrap:anywhere;font:12px/1.6 var(--dsh-font-family-code-default,ui-monospace,monospace)}.rs-preview{border:1px solid var(--line);background:var(--raised);border-radius:var(--radius-card);padding:16px;margin:16px 0}.rs-preview img{display:block;max-width:100%;max-height:70vh;object-fit:contain;margin:12px auto}.rs-preview iframe{width:100%;height:60vh;background:white;border:0}.rs-table-wrap{overflow-x:auto;border:1px solid var(--line-soft);border-radius:var(--radius-card)}.rs-table{width:100%;border-collapse:collapse;min-width:760px}.rs-table th,.rs-table td{padding:8px;text-align:left;vertical-align:top;border-bottom:1px solid var(--line-soft);overflow-wrap:anywhere}.rs-table th{color:var(--muted);background:var(--raised);font-weight:600;font-size:12px}.rs-tools{font-size:12px;color:var(--caption)}.rs-record{margin:0;padding:4px 0 4px 12px;border-left:1px solid var(--line)}.rs-record-row{display:grid;grid-template-columns:minmax(110px,180px) minmax(0,1fr);gap:8px;padding:3px 0;overflow-wrap:anywhere}.rs-record-nested{display:block}.rs-record-nested>.rs-record-key{display:block}.rs-record-key{color:var(--caption)}.rs-record-value{white-space:pre-wrap}.rs-mobile{display:none}.rs-mobile-nav{display:none}
@media(max-width:1100px){.rs-body{grid-template-columns:200px minmax(0,1fr) minmax(300px,min(var(--chat-width,390px),340px))}.rs-main{padding:20px}}@media(max-width:800px){.rs-grid{grid-template-columns:repeat(2,minmax(0,1fr))}.rs-record-row{display:block}.rs-record-key{display:block}.rs-head{flex-wrap:wrap}.rs-mobile-nav{display:flex;gap:4px;width:100%;order:1}.rs-mobile-nav button{flex:1}.rs-body,.rs[data-chat-open=false] .rs-body{display:block;overflow:hidden;padding:8px}.rs-rail,.rs-main,.rs-chat,.rs[data-chat-open=false] .rs-chat{display:none;height:100%;border:1px solid var(--line-soft)}.rs[data-mobile=evidence] .rs-rail,.rs[data-mobile=report] .rs-main,.rs[data-mobile=chat] .rs-chat,.rs[data-mobile=chat][data-chat-open=false] .rs-chat{display:flex;flex-direction:column}.rs-rail{overflow:auto}.rs-main-inner{width:100%}.rs-mobile{display:block}.rs-desktop{display:none!important}}@media(prefers-reduced-motion:reduce){.rs button{transition:none}}`;
    function Record({ value }) {
      if (value === null || value === undefined)
        return h(
          "span",
          { className: "rs-record-value" },
          value === null ? "Not reported" : "Not recorded",
        );
      if (typeof value !== "object")
        return h("span", { className: "rs-record-value" }, String(value));
      const entries = Array.isArray(value)
        ? value.map((v, i) => [String(i + 1), v])
        : Object.entries(value);
      if (!entries.length)
        return h(
          "span",
          { className: "rs-small" },
          Array.isArray(value) ? "No entries" : "No fields recorded",
        );
      return h(
        "div",
        { className: "rs-record" },
        ...entries.map(([key, item]) =>
          h(
            "div",
            {
              className: `rs-record-row${item !== null && typeof item === "object" ? " rs-record-nested" : ""}`,
              key,
            },
            h(
              "span",
              { className: "rs-record-key" },
              label(key.replace(/([a-z])([A-Z])/g, "$1 $2")),
            ),
            h(Record, { value: item }),
          ),
        ),
      );
    }
    function Advanced({ value }) {
      return h(
        "details",
        null,
        h("summary", null, "Advanced: raw JSON"),
        h("pre", { className: "rs-pre" }, JSON.stringify(value, null, 2)),
      );
    }
    // BEGIN GENERATED RESEARCH COMPONENTS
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

    function ResearchIcon({ name = 'file', size = 16 }) {
      const paths = { file:'M6 3h8l4 4v14H6V3Zm8 0v5h4', chat:'M4 4h16v11H9l-5 4V4Z', close:'m6 6 12 12M18 6 6 18', attach:'m9 13 6-6a3 3 0 0 1 4 4l-8 8a5 5 0 0 1-7-7l8-8', records:'M5 4h14v16H5V4Zm4 4h6m-6 4h6m-6 4h4' };
      return h('svg',{width:size,height:size,viewBox:'0 0 24 24',fill:'none',stroke:'currentColor',strokeWidth:1.5,strokeLinecap:'round',strokeLinejoin:'round','aria-hidden':true},h('path',{d:paths[name]||paths.file}));
    }
    function ResearchContext({ context, onRemove }) {
      return context ? h('div',{className:'rs-context','aria-label':'Attached research context'},h(ResearchIcon,{name:context.artifact?'file':'records',size:14}),h('span',{title:context.artifact||context.stage},context.artifact?.split('/').pop()||label(context.stage),h('small',null,`Run ${context.runId||'not selected'}${context.artifactHash?' · '+context.artifactHash.slice(0,8):''}${context.artifactRevision!=null?' · revision '+context.artifactRevision:''}`)),h('button',{type:'button','aria-label':'Remove attached context',onClick:onRemove},h(ResearchIcon,{name:'close',size:12}))) : null;
    }
    const productionDeskCss = `
    .rs{container-type:inline-size;font-size:13px;--caption:var(--dsw-alias-label-caption,#a7adb6)}.rs *{scrollbar-width:thin;scrollbar-color:var(--line) transparent}.rs ::selection{background:var(--accent);color:var(--bg)}.rs button{display:inline-flex;align-items:center;justify-content:center;gap:6px}.rs svg{flex:none;vertical-align:middle}.rs-body{grid-template-columns:250px minmax(0,1fr) var(--chat-width,340px);gap:0;padding:0;background:var(--bg)}.rs[data-chat-open=false] .rs-body{grid-template-columns:250px minmax(0,1fr)}.rs-rail{border:0;border-right:1px solid var(--line);border-radius:0;padding:0;display:flex;flex-direction:column;overflow:hidden}.rs-rail-project{padding:13px 12px 14px;border-bottom:1px solid var(--line);gap:7px;flex:none}.rs-rail-project>strong{font-size:11px;color:var(--muted);font-weight:500}.rs-rail-project select{font-size:12px;padding:6px}.rs-rail-project button{font-size:11px;padding:4px}.rs-tree{flex:1;min-height:120px;padding:0 8px}.rs-main{padding:0;border:0;border-radius:0;display:flex;flex-direction:column;overflow:hidden;min-width:0}.rs-main-inner{width:100%;flex:1;overflow:auto;padding:22px 24px 48px;margin:0;max-width:none}.rs-panel-nav{display:flex;overflow-x:auto;gap:16px;padding:0 20px;border-bottom:1px solid var(--line);height:40px;flex:none}.rs .rs-panel-nav button{padding:0;border:0;border-bottom:2px solid transparent;border-radius:0;background:none;color:var(--caption);font-size:11px;white-space:nowrap;flex:none}.rs .rs-panel-nav button[aria-current=true]{color:var(--ink);border-bottom-color:var(--accent)}.rs-document-tabs{height:39px;display:flex;align-items:stretch;overflow-x:auto;background:var(--panel);border-bottom:1px solid var(--line);padding:0 10px;gap:6px;flex:none}.rs-document-tabs>button,.rs-doc-tab{border:0;border-radius:0;border-bottom:2px solid transparent;font-size:11px;display:flex;align-items:center;white-space:nowrap;background:none;flex:none}.rs-document-tabs>button[aria-current=true],.rs-doc-tab.active{border-bottom-color:var(--accent)}.rs-doc-tab button{border:0;background:none;padding:5px;font-size:11px}.rs-document-tabs>button{padding:0 10px}.rs h1{font-size:20px;margin:0 0 8px;letter-spacing:-.025em}.rs-question{font-size:14px;max-width:72ch;margin-bottom:18px}.rs-run-management{margin-top:24px;border-top:1px solid var(--line);padding-top:10px}.rs-run-management>summary{font-size:12px;color:var(--muted);padding:10px 0}.rs-run-management>div{padding-top:14px}.rs-chat{border:0;border-left:1px solid var(--line);border-radius:0;background:var(--panel)}.rs-chat-head{padding:12px 16px;min-height:62px}.rs-chat-head details{display:inline-block;float:right}.rs-chat-head summary{font-size:10px}.rs-chat-head>.rs-small{font-size:10px;margin-top:4px}.rs-messages{padding:20px 16px}.rs-message{margin-bottom:24px}.rs-message>strong{font-size:11px;color:var(--muted);margin-bottom:10px}.rs-rich{font-size:13px;line-height:1.75}.rs-message.user{max-width:92%;padding:9px 12px;background:var(--raised);border-radius:12px 12px 4px 12px}.rs-message.user>strong{display:none}.rs-compose{border:0;padding:10px 12px 12px;background:var(--panel)}.rs-compose textarea{border:0;border-radius:0;background:transparent;padding:8px 1px;min-height:64px;font-size:13px}.rs-compose form{border:1px solid var(--line);border-radius:13px;background:var(--raised);padding:10px}.rs-compose .rs-row{margin-top:8px}.rs-compose .rs-small{font-size:10px}.rs-context{display:flex;align-items:center;gap:7px;border-radius:8px;padding:7px 8px;background:color-mix(in srgb,var(--accent) 15%,var(--panel));font-size:11px;margin-bottom:6px}.rs-context>span{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.rs-context small{display:block;font-size:9px;color:var(--muted);overflow:hidden;text-overflow:ellipsis}.rs-context button{border:0;background:none;padding:3px}.rs-attach-selection{font-size:10px!important;border:0!important;background:none!important;padding:0!important;color:var(--muted)!important}.rs-preview{margin:0;border:0;border-radius:0;padding:0;background:var(--bg)}.rs-preview>.rs-row{padding-bottom:14px;border-bottom:1px solid var(--line);margin-bottom:10px}.rs-preview>.rs-row>strong{font-size:14px}.rs-preview .rs-pre{padding:16px;border-radius:12px;background:var(--panel);line-height:1.8}.rs-preview button{font-size:11px}.rs-tools{margin:8px 0;font-size:11px}.rs-tools summary{font-size:11px;color:var(--muted)}.rs-head{min-height:46px}.rs-head button{font-size:11px}.rs-brand{font-size:13px;display:flex;align-items:center;gap:7px}.rs-warn{border-left-width:1px;border-radius:12px}.rs-paper-excerpt{border-left-width:1px}.rs-source-identity{font-size:11px}.rs .rs-tree-open{justify-content:start}.rs-tree .rs-file-name{font-size:12px}.rs[data-source-open=true] .rs-panel-nav{display:none}.rs-paper-header>div{min-width:0}.rs-record-value{overflow-wrap:anywhere}
    .rs-stage-track{border:0;border-radius:0;overflow:visible;background:transparent;padding-left:23px;gap:7px}.rs-stage-track::before{content:'';position:absolute;left:6px;top:20px;bottom:20px;border-left:1px solid var(--line)}.rs-stage-entry,.rs-stage-entry:last-child{border:1px solid var(--line);border-radius:12px;background:var(--panel)}.rs-stage-entry::before{left:-22px;top:16px;bottom:auto;width:7px;height:7px;border:1px solid var(--caption);border-radius:50%;background:var(--bg)}.rs-stage-entry:last-child::before{display:block}.rs-stage-entry.selected{border-color:color-mix(in srgb,var(--accent) 55%,var(--line));background:color-mix(in srgb,var(--accent) 10%,var(--panel))}.rs-stage-entry.selected::before{background:var(--accent);border-color:var(--accent)}.rs .rs-stage-card{background:transparent;border-radius:12px;gap:8px;padding:10px 11px}.rs .rs-stage-card[aria-pressed=true]{box-shadow:none;background:transparent}.rs-stage-number{min-width:14px;letter-spacing:0;background:transparent}.rs-stage-detail{padding:0 15px 15px 33px;background:transparent}.rs-stage-toolbar{border:1px solid var(--line);border-radius:12px;padding:10px 12px;background:var(--raised);margin-bottom:18px}.rs-stage-toolbar button{font-size:11px}.rs-paper-header{flex-wrap:wrap}.rs-paper-header .rs-paper-meta{min-width:0;overflow-wrap:anywhere}
    @media(max-width:1100px){.rs-body{grid-template-columns:225px minmax(0,1fr) minmax(300px,min(var(--chat-width,340px),340px))}.rs[data-chat-open=false] .rs-body{grid-template-columns:225px minmax(0,1fr)}.rs-main-inner{padding:18px 16px 36px}.rs-panel-nav{gap:14px;padding:0 16px}}
    @media(max-width:800px){.rs-body,.rs[data-chat-open=false] .rs-body{display:block;padding:0;overflow:hidden}.rs-main-inner{padding:18px 14px 36px;flex:1;min-height:0;overflow:auto}.rs-rail,.rs-main,.rs-chat,.rs[data-chat-open=false] .rs-chat{display:none;height:100%;border:0}.rs[data-mobile=report] .rs-main{display:flex;flex-direction:column}.rs[data-mobile=evidence] .rs-rail{display:flex;flex-direction:column;overflow:hidden}.rs[data-mobile=chat] .rs-chat{display:flex;flex-direction:column}.rs .rs-compose textarea{font-size:16px}.rs-tree{min-height:0}.rs-head .rs-mobile-nav button{font-size:12px}}
    @container(max-width:800px){.rs-head{flex-wrap:wrap}.rs .rs-mobile-nav{display:flex;gap:4px;width:100%;order:1}.rs-mobile-nav button{flex:1}.rs .rs-desktop{display:none!important}.rs .rs-mobile{display:block}.rs-body,.rs[data-chat-open=false] .rs-body{display:block;padding:0;overflow:hidden}.rs-main-inner{width:100%;padding:18px 14px;flex:1;min-height:0;overflow:auto}.rs-rail,.rs-main,.rs-chat,.rs[data-chat-open=false] .rs-chat{display:none;height:100%;border:0}.rs[data-mobile=report] .rs-main{display:flex;flex-direction:column}.rs[data-mobile=evidence] .rs-rail{display:flex;flex-direction:column;overflow:hidden}.rs[data-mobile=chat] .rs-chat{display:flex;flex-direction:column}.rs-compose textarea{font-size:16px}.rs-tree{min-height:0}}
    @media(prefers-reduced-motion:reduce){.rs *{transition:none!important}}
    `;

    // END GENERATED RESEARCH COMPONENTS
    function Studio() {
      const ctx = pluginContext;
      const [executionBackend, setExecutionBackend] = useState("native");
      const [projects, setProjects] = useState([]),
        [project, setProject] = useState(null),
        [selected, setSelected] = useState(""),
        [runId, setRunId] = useState(""),
        [view, setView] = useState("Overview");
      const [messages, setMessages] = useState({ messages: [], tools: [] }),
        [draft, setDraft] = useState(""),
        [preview, setPreview] = useState(null),
        [error, setError] = useState(""),
        [busy, setBusy] = useState(false),
        [loading, setLoading] = useState(true),
        [newForm, setNewForm] = useState(false),
        [startForm, setStartForm] = useState(false),
        [feedback, setFeedback] = useState(""),
        [sourcePath, setSourcePath] = useState(""),
        [mobile, setMobile] = useState("report"),
        [chatOpen, setChatOpen] = useState(true),
        [chatWidth, setChatWidth] = useState(340),
        [selectedStage, setSelectedStage] = useState(""),
        [draftContext, setDraftContext] = useState(null),
        [documents, setDocuments] = useState([]),
        [controlsOpen, setControlsOpen] = useState(false);
      const [title, setTitle] = useState(""),
        [question, setQuestion] = useState(""),
        [cwd, setCwd] = useState(""),
        [isolation, setIsolation] = useState("supervised"),
        [executionMode, setExecutionMode] = useState("autonomous"),
        [maxCellCorrections, setMaxCellCorrections] = useState(2),
        [timeoutSeconds, setTimeoutSeconds] = useState(60);
      const selection = useRef(""),
        selectionEpoch = useRef(0),
        previewEpoch = useRef(0),
        createKey = useRef(id()),
        chatKey = useRef(null),
        blobUrl = useRef(null),
        session = useRef(currentResearch(ctx));
      const controlsRef = useRef(null);
      useEffect(() => {if (controlsOpen) controlsRef.current?.scrollIntoView?.({block:"start"});}, [controlsOpen,view,preview]);
      function showError(e) {
        setError(`${e.code ? e.code + ": " : ""}${e.message || e}`);
      }
      async function list() {
        const v = await api("list");
        setProjects(asArray(v.projects));
        setExecutionBackend(v.capabilities?.executionBackend || "native");
        setCwd((c) => c || session.current?.cwd || v.defaultCwd || "");
        const matched = asArray(v.projects).find(
          (p) => p.sessionId === session.current?.id,
        );
        if (!selection.current && matched) choose(matched.id, false);
        else if (!selection.current && !session.current && v.projects?.length)
          choose(v.projects[0].id, true);
        else if (!selection.current) setNewForm(true);
      }
      function choose(projectId, switchSession = true) {
        selection.current = projectId;
        selectionEpoch.current++;
        previewEpoch.current++;
        setSelected(projectId);
        setProject(null);
        setMessages({ messages: [], tools: [] });
        setDraft("");
        setDraftContext(null);
        setSelectedStage("");
        setDocuments([]);
        chatKey.current = null;
        setPreview(null);
        setRunId("");
        setNewForm(false);
        setStartForm(false);
        setSourcePath("");
        setError("");
        api("load", { projectId })
          .then((p) => {
            if (selection.current !== projectId) return;
            setProject(p);
            setRunId(p.activeRunId || p.runs?.at(-1)?.id || "");
            if (switchSession && p.sessionId) {
              ctx.uiWorkspace?.openSession?.(p.sessionId);
              if (selection.current === p.id)
                ctx.layout?.selectPanel?.("research-studio");
            }
          })
          .catch(showError);
      }
      useEffect(() => {
        let live = true;
        list()
          .catch(showError)
          .finally(() => {
            if (live) setLoading(false);
          });
        return () => {
          live = false;
          selection.current = "";
        };
      }, []);
      useEffect(() => {
        if (!selected) return;
        let alive = true;
        async function poll() {
          try {
            const [p, m] = await Promise.all([
              api("load", { projectId: selected }),
              api("messages", { projectId: selected }),
            ]);
            if (alive && selection.current === selected) {
              setProject(p);
              setMessages(m);
              setRunId((r) => r || p.activeRunId || p.runs?.at(-1)?.id || "");
            }
          } catch (e) {
            if (alive && selection.current === selected) showError(e);
          }
        }
        poll();
        const timer = setInterval(poll, 850);
        return () => {
          alive = false;
          clearInterval(timer);
        };
      }, [selected]);
      useEffect(() => {
        let previous = session.current?.id || null;
        let generation = 0;
        return (
          observeResearch(ctx, () => {
            const next = currentResearch(ctx);
            if (next?.id !== previous) generation++;
            if (!next || next.id === previous) {
              previous = next?.id || null;
              return;
            }
            previous = next.id;
            session.current = next;
            const requested = generation;
            api("list")
              .then((v) => {
                if (
                  requested !== generation ||
                  currentResearch(ctx)?.id !== next.id
                )
                  return;
                setProjects(asArray(v.projects));
                const found = asArray(v.projects).find(
                  (p) => p.sessionId === next.id,
                );
                if (found && selection.current !== found.id)
                  choose(found.id, false);
                else if (!found) {
                  selection.current = "";
                  selectionEpoch.current++;
                  previewEpoch.current++;
                  setSelected("");
                  setProject(null);
                  setMessages({ messages: [], tools: [] });
                  setCwd(next.cwd || v.defaultCwd || "");
                  setNewForm(true);
                }
              })
              .catch(showError);
          }) || (() => {})
        );
      }, []);
      useEffect(
        () => () => {
          if (blobUrl.current) URL.revokeObjectURL(blobUrl.current);
        },
        [],
      );
      async function open(path, hash, line, sourceRunId) {
        if (!selected) return;
        const requested = ++previewEpoch.current;
        setMobile("report");
        setPreview({ path, loading: true, line, sourceRunId });
        try {
          const v = await api("artifact", { projectId: selected, path, hash });
          if (
            selection.current !== selected ||
            previewEpoch.current !== requested
          )
            return;
          if (blobUrl.current) {
            URL.revokeObjectURL(blobUrl.current);
            blobUrl.current = null;
          }
          if (
            v.encoding === "base64" &&
            (v.mime === "application/pdf" ||
              /^image\/(png|jpeg|webp|gif)$/.test(v.mime))
          ) {
            const raw = atob(v.content);
            const bytes = Uint8Array.from(raw, (c) => c.charCodeAt(0));
            blobUrl.current = URL.createObjectURL(
              new Blob([bytes], { type: v.mime }),
            );
          }
          const matchingRuns = [
            ...new Set(
              evidenceFiles(project)
                .filter(
                  (f) => f.path === path && f.sha256 === v.hash && f.runId,
                )
                .map((f) => f.runId),
            ),
          ];
          const source = {
            ...v,
            line,
            sourceRunId:
              sourceRunId ||
              (matchingRuns.length === 1 ? matchingRuns[0] : undefined),
            url: blobUrl.current,
          };
          setPreview(source);
          setDocuments(xs => [...xs.filter(d => !(d.path === source.path && d.hash === source.hash && d.sourceRunId === source.sourceRunId)), {path:source.path,hash:source.hash,line:source.line,sourceRunId:source.sourceRunId}]);
          return source;
        } catch (e) {
          if (
            selection.current === selected &&
            previewEpoch.current === requested
          )
            setPreview({ path, error: e.message });
        }
      }
      async function command(action, extra = {}) {
        if (!project || busy) return;
        const epoch = selectionEpoch.current;
        setBusy(true);
        setError("");
        try {
          const p = await api("command", {
            projectId: project.id,
            command: {
              action,
              expectedRevision: project.revision,
              idempotencyKey: id(),
              ...extra,
            },
          });
          if (selection.current === p.id && epoch === selectionEpoch.current) {
            setProject(p);
            setStartForm(false);
          }
        } catch (e) {
          if (/REVISION|CONFLICT/.test(e.code || "")) {
            try {
              const latest = await api("load", { projectId: project.id });
              if (
                epoch === selectionEpoch.current &&
                selection.current === project.id
              )
                setProject(latest);
            } catch {}
            if (
              epoch === selectionEpoch.current &&
              selection.current === project.id
            )
              setError(
                "Project changed. The latest state was loaded; review it and retry your action.",
              );
          } else if (
            epoch === selectionEpoch.current &&
            selection.current === project.id
          )
            showError(e);
        } finally {
          setBusy(false);
        }
      }
      async function create(e) {
        e.preventDefault();
        setBusy(true);
        setError("");
        try {
          const p = await api("create", {
            title,
            question,
            cwd,
            idempotencyKey: createKey.current,
            policy: {
              isolation,
              executionMode,
              maxCellCorrections: Number(maxCellCorrections),
              experimentTimeoutMs: Number(timeoutSeconds) * 1000,
            },
            ...(session.current?.id ? { sessionId: session.current.id } : {}),
          });
          createKey.current = id();
          setProjects((xs) => [...xs.filter((x) => x.id !== p.id), p]);
          choose(p.id, true);
        } catch (e) {
          showError(e);
        } finally {
          setBusy(false);
        }
      }
      function contextSnapshot(overrides = {}) {
        const source = preview && !preview.loading && !preview.error ? preview : null;
        const contextRunId = source?.sourceRunId || runId || undefined;
        const contextRun = asArray(project?.runs).find(r=>r.id===contextRunId);
        const file = source && evidenceFiles(project).find(f=>f.path===source.path && f.sha256===source.hash && (!source.sourceRunId || f.runId===source.sourceRunId));
        return {
          runId: contextRunId,
          stage: source ? file?.stage || contextRun?.stage || selectedStage || project?.stage : selectedStage || run?.stage || project?.stage,
          artifact: source?.path,
          artifactHash: source?.hash,
          artifactRevision: source?.revision,
          artifactLine: source?.line,
          ...overrides,
        };
      }
      function selectStage(stage) {
        setSelectedStage(stage);
        if (!draft.trim()) setDraftContext(null);
        setView("Overview");
        previewEpoch.current++;
        setPreview(null);
        setMobile("report");
      }
      function askStage(stage, text, file) {
        setDraftContext(contextSnapshot({stage, artifact:file?.path, artifactHash:file?.sha256, artifactRevision:file?.revision, artifactLine:undefined}));
        setDraft(text);
        chatKey.current = null;
        setChatOpen(true);
        setMobile("chat");
      }
      async function attachFile(file) {
        const projectId = selected;
        const source = await open(file.path, file.sha256, undefined, file.runId);
        if (!source || selection.current !== projectId) return;
        setDraftContext(contextSnapshot({runId:file.runId || runId || undefined,stage:file.stage || selectedStage || run?.stage || project?.stage,artifact:source.path,artifactHash:source.hash,artifactRevision:source.revision,artifactLine:source.line}));
        if (!draft.trim()) setDraft("Explain this evidence and its limits.");
        chatKey.current = null;
        setChatOpen(true);
        setMobile("chat");
      }
      function closeSource() {
        previewEpoch.current++;
        setPreview(null);
      }
      async function send() {
        if (!draft.trim() || !project || messages.running || busy) return;
        const epoch = selectionEpoch.current;
        const request = chatKey.current || {requestId:id(),text:draft.trim(),context:draftContext || contextSnapshot()};
        chatKey.current = request;
        setDraftContext(request.context);
        setBusy(true);
        try {
          await api("chat", {
            projectId: project.id,
            text: request.text,
            requestId: request.requestId,
            ...request.context,
            clientTimeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
          });
          if (selection.current === project.id && epoch === selectionEpoch.current) {
            setDraft("");
            setDraftContext(null);
            chatKey.current = null;
            const latest = await api("messages", { projectId: project.id });
            if (selection.current === project.id && epoch === selectionEpoch.current) setMessages(latest);
          }
        } catch (e) {
          if (selection.current === project.id && epoch === selectionEpoch.current) setError(
            `Message outcome may be uncertain. Check the conversation before retrying. ${e.message}`,
          );
        } finally {
          setBusy(false);
        }
      }
      function downloadSource() {
        if (!preview || preview.loading || preview.error) return;
        const data =
          preview.encoding === "base64"
            ? Uint8Array.from(atob(preview.content), (c) => c.charCodeAt(0))
            : preview.content;
        const url = URL.createObjectURL(
          new Blob([data], {
            type: preview.mime || "application/octet-stream",
          }),
        );
        const a = document.createElement("a");
        a.href = url;
        a.download = preview.path.split("/").pop() || "source";
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      }
      async function download(exportId) {
        try {
          const response = await fetch(
            `/research-studio/download?${new URLSearchParams({ projectId: project.id, exportId })}`,
          );
          if (!response.ok)
            throw new Error((await response.text()).slice(0, 300));
          const url = URL.createObjectURL(await response.blob());
          const a = document.createElement("a");
          a.href = url;
          a.download = `research-${exportId}.zip`;
          a.click();
          setTimeout(() => URL.revokeObjectURL(url), 1000);
        } catch (e) {
          showError(e);
        }
      }
      const run = asArray(project?.runs).find((r) => r.id === runId);
      const manuscript = !runId || project?.manuscript?.runId === runId ? project?.manuscript : null;
      const cleanup = project?.status === "cleanup_unverified";
      const filtered = (items) =>
        asArray(items).filter((x) => !runId || !x.runId || x.runId === runId);
      const openButton = (path, hash, runContext) =>
        h(
          "button",
          {
            className: "rs-file",
            key: `${path}-${hash || ""}-${runContext || ""}`,
            title: `${path}${hash ? ` (${hash})` : ""}${runContext ? ` · run ${runContext}` : ""}`,
            "aria-label": `Open evidence ${path}${hash ? `, version ${hash}` : ""}${runContext ? `, run ${runContext}` : ""}`,
            onClick: () => {
              open(path, hash, undefined, runContext);
              setMobile("report");
            },
          },
          h("span", { className: "rs-file-name" }, path.split("/").pop()),
          h(
            "span",
            { className: "rs-file-context" },
            `${path}${hash ? ` · ${hash.slice(0, 8)}` : ""}${runContext ? ` · run ${runContext}` : ""}`,
          ),
        );
      const rows = (items, empty) =>
        items.length
          ? items.map((item, i) =>
              h(
                "details",
                { className: "rs-box", key: item.id || i },
                h(
                  "summary",
                  null,
                  h(
                    "strong",
                    null,
                    item.title ||
                      item.name ||
                      item.dimension ||
                      item.stage ||
                      item.id ||
                      `Entry ${i + 1}`,
                  ),
                  " ",
                  h(
                    "span",
                    { className: "rs-small" },
                    label(item.status || item.verdict || ""),
                  ),
                ),
                h(Record, { value: item }),
                h(Advanced, { value: item }),
              ),
            )
          : h("div", { className: "rs-empty" }, empty);
      const tabs = [
        "Overview",
        "Literature",
        "Trajectory",
        "Ideas",
        "Experiments",
        "Ablations",
        "Manuscript",
        "Reviews",
        "Audits",
        "Exports",
      ];
      const autonomyControls = () =>
        h(
          "div",
          { className: "rs-form" },
          h(
            "label",
            null,
            "Run behavior",
            h(
              "select",
              {
                "aria-label": "Run behavior",
                value: executionMode,
                onChange: (e) => {
                  setExecutionMode(e.target.value);
                  createKey.current = id();
                },
              },
              h(
                "option",
                { value: "autonomous" },
                "Autonomous — continue and repair automatically",
              ),
              h(
                "option",
                { value: "manual" },
                "Manual recovery — stop after a failed cell",
              ),
            ),
          ),
          executionMode === "autonomous" &&
            h(
              "label",
              null,
              "Automatic repairs per experiment cell",
              h("input", {
                type: "number",
                min: 0,
                max: 5,
                step: 1,
                value: maxCellCorrections,
                "aria-label": "Automatic repairs per experiment cell",
                onChange: (e) => {
                  setMaxCellCorrections(e.target.value);
                  createKey.current = id();
                },
              }),
            ),
          h(
            "p",
            { className: "rs-small" },
            "After starting, agents continue through the configured research stages without step-by-step approval. Saved limits still apply; pause and cancel remain available.",
          ),
        );
      let content;
      if (newForm || (!project && !loading && !selected))
        content = h(
          "form",
          { className: "rs-form", onSubmit: create },
          h("h1", null, "Start a research project"),
          h(
            "p",
            null,
            "Connect a question and working directory to this Research conversation. Creating a project does not start a run.",
          ),
          ...[
            [title, setTitle, "Project title", "input"],
            [question, setQuestion, "Research question", "textarea"],
            [cwd, setCwd, "Working directory", "input"],
          ].map(([value, set, name, tag]) =>
            h(
              "label",
              { key: name },
              name,
              h(tag, {
                value,
                required: true,
                onChange: (e) => {
                  set(e.target.value);
                  createKey.current = id();
                },
              }),
            ),
          ),
          h(
            "details",
            null,
            h("summary", null, "Execution policy"),
            autonomyControls(),
            h(
              "p",
              null,
              "Choose the experiment boundary and per-process time limit before creating the project. Paper loop bounds remain finite. Supervised execution cannot receive full isolated integrity status.",
            ),
            h(
              "label",
              null,
              "Isolation",
              h(
                "select",
                {
                  "aria-label": "Experiment isolation",
                  value: isolation,
                  onChange: (e) => {
                    setIsolation(e.target.value);
                    createKey.current = id();
                  },
                },
                h("option", { value: "supervised" }, "Supervised — unconfined"),
                h(
                  "option",
                  { value: "bwrap" },
                  "bwrap — isolated, Linux required",
                ),
              ),
            ),
            h(
              "label",
              null,
              "Experiment timeout (seconds)",
              h("input", {
                type: "number",
                min: 1,
                max: 86400,
                step: 1,
                required: true,
                value: timeoutSeconds,
                onChange: (e) => {
                  setTimeoutSeconds(e.target.value);
                  createKey.current = id();
                },
              }),
            ),
          ),
          h(
            "button",
            { className: "rs-primary", disabled: busy, type: "submit" },
            "Create project",
          ),
        );
      else if (!project)
        content = h(
          "div",
          { className: "rs-empty" },
          loading ? "Loading Research Studio…" : "Loading project…",
        );
      else {
        const header = h(
          React.Fragment,
          null,
          h("div", { className: "rs-small" }, project.title, " / ", view),
          h("h1", null, view === "Overview" ? "Research record" : view),
          view === "Overview" &&
            h("p", { className: "rs-question" }, project.question),
          h(
            "div",
            { className: "rs-row" },
            h("span", { className: "rs-status" }, label(project.status)),
            h(
              "span",
              { className: "rs-small" },
              `Stage: ${label(run?.stage || project.stage)} · Revision ${project.revision}`,
            ),
          ),
        );
        let body;
        if (view === "Overview")
          body = h(
            React.Fragment,
            null,
            h(
              "p",
              null,
              "Research activity and evidence are saved to this project. Asking the assistant does not start an experiment.",
            ),
            h(
              "div",
              { className: "rs-grid" },
              ...[
                ["Current run", runId || "None"],
                ["Stage", label(run?.stage || project.stage)],
                ["Integrity", label(project.integrity || "unverified")],
                [
                  "Isolation",
                  label(project.policy?.isolation || "not reported"),
                ],
              ].map(([a, b]) =>
                h(
                  "div",
                  { className: "rs-metric", key: a },
                  h("span", { className: "rs-small" }, a),
                  h("strong", null, b),
                ),
              ),
            ),
            run &&
              h(
                "section",
                { className: "rs-box" },
                h("h2", null, "Run record"),
                h(
                  "div",
                  { className: "rs-grid" },
                  h(
                    "div",
                    null,
                    h("span", { className: "rs-small" }, "Elapsed"),
                    h(
                      "strong",
                      null,
                      run.startedAt
                        ? `${Math.max(0, Math.round(((run.endedAt ? Date.parse(run.endedAt) : Date.now()) - Date.parse(run.startedAt)) / 1000))} seconds`
                        : "Not reported",
                    ),
                  ),
                  h(
                    "div",
                    null,
                    h("span", { className: "rs-small" }, "Baseline receipts"),
                    h("strong", null, (run.baselineExperimentIds || []).length),
                  ),
                  h(
                    "div",
                    null,
                    h("span", { className: "rs-small" }, "Terminal reason"),
                    h(
                      "strong",
                      null,
                      label(run.terminalReason || "Not reported"),
                    ),
                  ),
                ),
                h(
                  "details",
                  null,
                  h("summary", null, "Bounded counters and limits"),
                  h(Record, {
                    value: {
                      counters: run.counters || {},
                      limits: run.policy || project.policy || {},
                      methodReviewRounds: run.methodReviewRounds ?? null,
                    },
                  }),
                ),
                h("h3", null, "Latest attempt provenance"),
                h(
                  "p",
                  null,
                  "Assigned and observed routes are shown separately. Usage is reported by the native provider and may be incomplete. Check reportedCalls and calls when supplied; cost is not estimated.",
                ),
                h(
                  "details",
                  null,
                  h("summary", null, "Route and usage details"),
                  h(Record, {
                    value: (() => {
                      const a = asArray(run.attempts).at(-1);
                      return a
                        ? {
                            stage: a.stage,
                            status: a.status,
                            assigned: a.model?.assigned ?? null,
                            observed: a.model?.observed ?? null,
                            usage: a.usage ?? null,
                            implementationAssigned:
                              a.implementationModel?.assigned ?? null,
                            implementationObserved:
                              a.implementationModel?.observed ?? null,
                            implementationUsage: a.implementationUsage ?? null,
                          }
                        : {
                            status: "No attempt recorded",
                            assigned: null,
                            observed: null,
                            usage: null,
                          };
                    })(),
                  }),
                ),
              ),
            cleanup &&
              h(
                "div",
                { className: "rs-box rs-warn" },
                "Cleanup is unverified. A process group may still be running; start and resume are unavailable until ownership is resolved.",
                h(Record, { value: project.pendingExperiment || {} }),
              ),
            h("h2", null, "Run controls"),
            run && h("p", {className:"rs-small"}, `Execution: ${(run.executionBackend ?? "conductor") === "conductor" ? "Conductor" : "Normal"}`),
            h(
              "div",
              { className: "rs-row" },
              h(
                "button",
                {
                  onClick: () => setStartForm((x) => !x),
                  disabled:
                    busy ||
                    cleanup ||
                    [
                      "running",
                      "pausing",
                      "waiting_for_checkpoint",
                      "paused",
                      "execution_error",
                      "blocked",
                    ].includes(project.status),
                },
                "Start run",
              ),
              h(
                "button",
                {
                  onClick: () => command("pause"),
                  disabled: busy || project.status !== "running",
                },
                "Pause",
              ),
              h(
                "button",
                {
                  onClick: () => command("cancel"),
                  disabled:
                    busy ||
                    ![
                      "running",
                      "pausing",
                      "waiting_for_checkpoint",
                      "paused",
                      "execution_error",
                      "blocked",
                    ].includes(project.status),
                },
                "Cancel run",
              ),
              h(
                "button",
                {
                  onClick: () => command("resume"),
                  disabled:
                    busy ||
                    cleanup ||
                    runId !== project.activeRunId ||
                    !["paused", "execution_error", "blocked"].includes(
                      project.status,
                    ) ||
                    !!run?.pendingMatrix?.failedCell ||
                    !!run?.pendingMatrix?.interruptedCell,
                },
                "Resume",
              ),
            ),
            startForm &&
              h(
                "div",
                { className: "rs-box" },
                h("strong", null, "Start a bounded run"),
                h(
                  "p",
                  null,
                  `Profile: ${project.policy?.profile || "configured policy"}; isolation: ${project.policy?.isolation || "not reported"}. The configured project policy and its limits apply. Starting launches research work.`,
                ),
                h("label", {className:"rs-label"}, "Execution ",
                  h("select", {value:executionBackend, "aria-label":"Research execution", disabled:busy,
                    onChange:e=>setExecutionBackend(e.target.value)},
                    h("option", {value:"native"}, "Normal"),
                    h("option", {value:"conductor"}, "Conductor"))),
                autonomyControls(),
                h(Record, {
                  value: {
                    ...project.policy,
                    executionMode,
                    maxCellCorrections: Number(maxCellCorrections),
                  },
                }),
                h(Advanced, { value: project.policy || {} }),
                h(
                  "button",
                  {
                    className: "rs-primary",
                    disabled: busy,
                    onClick: () =>
                      command("start", {
                        executionBackend,
                        executionMode,
                        maxCellCorrections: Number(maxCellCorrections),
                      }),
                  },
                  "Start research",
                ),
              ),
            runId === project.activeRunId &&
              run?.pendingMatrix?.failedCell &&
              h(
                "div",
                { className: "rs-box rs-warn" },
                h("strong", null, "A matrix cell failed"),
                h(
                  "p",
                  null,
                  run?.policy?.executionMode === "autonomous"
                    ? "Automatic repair stopped at the configured limit or a non-recoverable error. Failed attempts and successful cells remain saved. Review the error before requesting another attempt."
                    : "The failed attempt remains in the history. Add correction feedback and explicitly retry this cell.",
                ),
                h("textarea", {
                  value: feedback,
                  onChange: (e) => setFeedback(e.target.value),
                  placeholder: "Correction feedback (optional)",
                }),
                h(
                  "button",
                  {
                    disabled: busy || cleanup,
                    onClick: () =>
                      command("resume", {
                        retryFailed: true,
                        retryInterrupted: !!run?.pendingMatrix?.interruptedCell,
                        feedback,
                      }),
                  },
                  "Retry failed cell",
                ),
              ),
            runId === project.activeRunId &&
              run?.pendingMatrix?.interruptedCell &&
              h(
                "div",
                { className: "rs-box rs-warn" },
                h("strong", null, "An experiment was interrupted"),
                h(
                  "p",
                  null,
                  "Retry only after process ownership has been cleaned up.",
                ),
                h(
                  "button",
                  {
                    disabled: busy || cleanup,
                    onClick: () =>
                      command("resume", {
                        retryInterrupted: true,
                        retryFailed: !!run?.pendingMatrix?.failedCell,
                        feedback,
                      }),
                  },
                  "Retry interrupted cell",
                ),
              ),
            h("h2", null, "Import evidence"),
            h(
              "p",
              null,
              "Import a file from the project working directory. Imported evidence does not imply completed research.",
            ),
            h(
              "div",
              { className: "rs-row" },
              h("input", {
                "aria-label": "Source path",
                placeholder: "Relative path to a source file",
                value: sourcePath,
                onChange: (e) => setSourcePath(e.target.value),
              }),
              h(
                "button",
                {
                  disabled:
                    busy ||
                    !sourcePath.trim() ||
                    ["running", "pausing", "waiting_for_checkpoint"].includes(
                      project.status,
                    ),
                  onClick: () =>
                    command("source_import", {
                      sources: [{ path: sourcePath.trim() }],
                    }),
                },
                "Import source",
              ),
            ),
            h("h2", null, "Run history"),
            rows(asArray(project.runs).slice().reverse(), "No runs yet."),
          );
        if (view === "Overview")
          body = h(React.Fragment, null,
            h(ResearchStageDeck, {project,run,runId,selectedStage:selectedStage || run?.stage || project.stage,onSelect:selectStage,onAsk:askStage,onOpen:f=>open(f.path,f.sha256,undefined,f.runId)}),
            h("details", {className:"rs-run-management",ref:controlsRef,open:controlsOpen,onToggle:e=>setControlsOpen(e.currentTarget.open)},h("summary",null,"Run controls and project setup"),h("div",null,body)));
        if (["Literature","Ablations","Reviews"].includes(view))
          body = h(ResearchPaperPanel,{view,project,run,runId,onSelect:selectStage,onAsk:askStage,onOpen:f=>open(f.path,f.sha256,undefined,f.runId)});
        if (view === "Trajectory")
          body = rows(
            [...filtered(project.events), ...asArray(run?.attempts)],
            "No trajectory has been recorded for this run.",
          );
        if (view === "Ideas")
          body = h(
            React.Fragment,
            null,
            h("h2", null, "Limitations"),
            rows(
              filtered(project.limitations),
              "No limitations have been recorded yet.",
            ),
            h("h2", null, "Ideas and novelty evidence"),
            ...filtered(project.ideas).map((idea, i) =>
              h(
                "article",
                { className: "rs-box", key: idea.id || i },
                h("h3", null, idea.id || `Idea ${i + 1}`),
                h(
                  "div",
                  { className: "rs-rich" },
                  idea.hypothesis || "Hypothesis not reported",
                ),
                h("p", null, `Mechanism: ${idea.mechanism || "Not reported"}`),
                h(
                  "p",
                  null,
                  `Parents: ${(idea.parents || []).join(", ") || "None reported"}`,
                ),
                h(
                  "p",
                  null,
                  `Novelty score: ${idea.novelty?.score ?? "Not reported"}. ${idea.novelty?.rationale || ""}`,
                ),
                ...asArray(idea.novelty?.references).map((ref, j) =>
                  h(
                    "div",
                    { key: j },
                    ref.title || "Reference",
                    ref.artifact &&
                      h(
                        "button",
                        {
                          className: "rs-link",
                          onClick: () => open(ref.artifact),
                        },
                        " Open evidence",
                      ),
                  ),
                ),
                h(
                  "details",
                  null,
                  h("summary", null, "Full record"),
                  h(Record, { value: idea }),
                  h(Advanced, { value: idea }),
                ),
              ),
            ),
            !filtered(project.ideas).length &&
              h(
                "div",
                { className: "rs-empty" },
                "No ideas have been recorded yet.",
              ),
          );
        if (view === "Experiments") {
          const attempts = filtered(project.experiments);
          body = attempts.length
            ? h(
                "div",
                {
                  className: "rs-table-wrap",
                  role: "region",
                  "aria-label": "Experiment records",
                  tabIndex: 0,
                },
                h(
                  "table",
                  { className: "rs-table" },
                  h(
                    "thead",
                    null,
                    h(
                      "tr",
                      null,
                      ...[
                        "Experiment",
                        "Stage / type",
                        "Status",
                        "Dataset / split / seed",
                        "Metrics / direction",
                        "Baseline with same identifiers",
                        "Receipt",
                      ].map((x) => h("th", { key: x }, x)),
                    ),
                  ),
                  h(
                    "tbody",
                    null,
                    ...attempts.map((x, i) =>
                      h(
                        "tr",
                        { key: x.id || i },
                        h("td", null, x.title || x.name || x.id),
                        h("td", null, label(x.stage || "Not reported")),
                        h("td", null, label(x.status || x.verdict)),
                        h(
                          "td",
                          null,
                          [
                            x.dataset,
                            x.split,
                            x.seed == null ? null : `seed ${x.seed}`,
                          ]
                            .filter(Boolean)
                            .join(" / ") || "Not reported",
                        ),
                        h(
                          "td",
                          null,
                          asArray(x.metrics).length
                            ? asArray(x.metrics).map((m, j) =>
                                h(
                                  "div",
                                  { key: j },
                                  `${m.name || "Metric"}: ${m.value ?? "Not reported"}${m.unit ? ` ${m.unit}` : ""} (${project.protocol?.metrics?.find((p) => p.name === m.name)?.direction || "direction not reported"})`,
                                ),
                              )
                            : "Not reported",
                        ),
                        h(
                          "td",
                          null,
                          (() => {
                            const base = attempts.find(
                              (b) =>
                                b.stage === "baseline" &&
                                x.dataset != null &&
                                x.split != null &&
                                x.seed != null &&
                                x.benchmarkId != null &&
                                b.dataset === x.dataset &&
                                b.split === x.split &&
                                b.seed === x.seed &&
                                b.benchmarkId === x.benchmarkId,
                            );
                            return base
                              ? h(
                                  "div",
                                  null,
                                  h("strong", null, base.id),
                                  h(
                                    "div",
                                    { className: "rs-small" },
                                    `${label(base.status || "status not reported")}; input hashes not compared here`,
                                  ),
                                  h(Record, {
                                    value:
                                      base.metrics || "Metrics not reported",
                                  }),
                                )
                              : "Not recorded";
                          })(),
                        ),
                        h(
                          "td",
                          null,
                          h(
                            "details",
                            null,
                            h("summary", null, "Details"),
                            h(Record, { value: x }),
                            h(Advanced, { value: x }),
                          ),
                        ),
                      ),
                    ),
                  ),
                ),
              )
            : h(
                "div",
                { className: "rs-empty" },
                "No experiments have been recorded yet.",
              );
        }
        if (view === "Manuscript")
          body = h(
            React.Fragment,
            null,
            manuscript?.formatting &&
              h(
                "div",
                { className: "rs-box" },
                h("h2", null, "Conference manuscript"),
                h(
                  "p",
                  null,
                  manuscript.formatting.status === "rendered"
                    ? "ICLR 2025 format · Research Studio draft"
                    : `PDF ${manuscript.formatting.status}: ${manuscript.formatting.reason || "See rendering receipt"}`,
                ),
                manuscript.formatting.pdf &&
                  openButton(manuscript.formatting.pdf),
                openButton(manuscript.formatting.receipt),
              ),
            rows(
              filtered(project.reviews),
              "No manuscript reviews have been recorded yet.",
            ),
            ...filtered(evidenceFiles(project))
              .filter((f) => f.path?.startsWith("manuscript/"))
              .map((f) => openButton(f.path, f.sha256, f.runId)),
          );
        if (view === "Audits")
          body = rows(
            filtered(project.audits),
            "No audits have been recorded. Integrity remains unverified.",
          );
        if (view === "Exports")
          body = h(
            React.Fragment,
            null,
            h(
              "p",
              null,
              "Create an immutable manifest and download its registered evidence bundle.",
            ),
            h(
              "button",
              { onClick: () => command("export"), disabled: busy },
              "Create export",
            ),
            ...asArray(project.exports).map((x, i) =>
              h(
                "div",
                { className: "rs-box", key: x.id || i },
                h("strong", null, x.id || "Export"),
                h("div", { className: "rs-small" }, x.createdAt || ""),
                h("button", { onClick: () => download(x.id) }, "Download ZIP"),
              ),
            ),
          );
        content = h(
          React.Fragment,
          null,
          !preview && !["Literature","Ablations","Reviews"].includes(view) && header,
          preview &&
            h(
              "section",
              { className: "rs-preview" },
              h(
                "div",
                { className: "rs-row" },
                h("strong", null, preview.path),
                h("span", { className: "rs-small" }, preview.line || ""),
                h("span", { className: "rs-spacer" }),
                h("button", {disabled:!!preview.loading || !!preview.error,onClick:()=>{
                  setDraftContext(contextSnapshot());
                  if(!draft.trim()) setDraft("Explain this source and its research context.");
                  chatKey.current=null;setChatOpen(true);setMobile("chat");
                }}, h(ResearchIcon,{name:"attach",size:14}), "Ask about source"),
                h(
                  "button",
                  {
                    onClick: downloadSource,
                    disabled: !!preview.loading || !!preview.error,
                  },
                  "Download source",
                ),
                h(
                  "button",
                  {
                    onClick: () => {
                      previewEpoch.current++;
                      setPreview(null);
                    },
                  },
                  "Close source",
                ),
              ),
              !preview.loading &&
                !preview.error &&
                h(
                  "div",
                  {
                    className: "rs-source-identity",
                    "aria-label": "Source identity",
                  },
                  `Version ${preview.hash || "not recorded"}`,
                  preview.revision != null
                    ? ` · Revision ${preview.revision}`
                    : "",
                  preview.line ? ` · ${preview.line}` : "",
                  preview.sourceRunId ? ` · Run ${preview.sourceRunId}` : "",
                ),
              preview.loading
                ? "Loading source…"
                : preview.error
                  ? h("p", null, preview.error)
                  : preview.url
                    ? preview.mime.startsWith("image/")
                      ? h("img", { src: preview.url, alt: preview.path })
                      : h("iframe", {
                          src: preview.url,
                          title: preview.path,
                          sandbox: "",
                        })
                    : preview.encoding === "base64"
                      ? h("p", null, "Binary source preview is unavailable.")
                      : h("pre", { className: "rs-pre" }, preview.content),
            ),
          !preview && h("hr", { className: "rs-rule" }),
          !preview && body,
        );
      }
      return h(
        "div",
        {
          className: "rs",
          "data-mobile": mobile,
          "data-chat-open": chatOpen,
          "data-source-open": !!preview,
          style: { "--chat-width": `${chatWidth}px` },
        },
        h("style", null, css + explorerCss + researchPanelCss + productionDeskCss),
        h(
          "header",
          { className: "rs-head" },
          h(
            "div",
            { className: "rs-brand" },
            h(ResearchIcon,{name:"records",size:16}),
            "Research Studio",
          ),
          h("span", { className: "rs-spacer" }),
          project && h("button",{type:"button",onClick:()=>{setView("Overview");closeSource();setControlsOpen(true);setMobile("report");controlsRef.current?.scrollIntoView?.({block:"start"});}},"Run controls"),
          h(
            "div",
            { className: "rs-mobile-nav", "aria-label": "Workspace panels" },
            ...[
              ["report", "Report"],
              ["evidence", "Evidence"],
              ["chat", "Assistant"],
            ].map(([panel, name]) =>
              h(
                "button",
                {
                  key: panel,
                  "aria-pressed": mobile === panel,
                  onClick: () => {
                    if (panel === "chat") setChatOpen(true);
                    setMobile(panel);
                  },
                },
                name,
              ),
            ),
          ),
          h(
            "button",
            {
              className: "rs-desktop",
              onClick: () => setChatOpen(!chatOpen),
              "aria-expanded": chatOpen,
            },
            chatOpen ? "Hide assistant" : "Show assistant",
          ),
          h(
            "button",
            { onClick: () => ctx.layout?.selectPanel?.(null) },
            "Back to chat",
          ),
        ),
        error &&
          h(
            "div",
            { className: "rs-error", role: "alert" },
            error,
            " ",
            h("button", { onClick: () => setError("") }, "Dismiss"),
          ),
        h(
          "div",
          { className: "rs-body" },
          h(
            "nav",
            { className: "rs-rail", "aria-label": "Research sections" },
            h(
              "div",
              { className: "rs-rail-project" },
              h("strong", null, "Project and run"),
              h(
                "select",
                {
                  "aria-label": "Project",
                  value: selected,
                  onChange: (e) => choose(e.target.value),
                },
                !selected && h("option", { value: "" }, "Select a project"),
                ...projects.map((p) =>
                  h("option", { key: p.id, value: p.id }, p.title),
                ),
              ),
              h(
                "button",
                {
                  onClick: () => {
                    selection.current = "";
                    selectionEpoch.current++;
                    previewEpoch.current++;
                    setSelected("");
                    setProject(null);
                    setNewForm(true);
                    setMobile("report");
                    session.current = null;
                    createKey.current = id();
                  },
                },
                "New project",
              ),
              project &&
                h(
                  "select",
                  {
                    "aria-label": "Run",
                    value: runId,
                    onChange: (e) => {setRunId(e.target.value);setSelectedStage("");if(!draft.trim())setDraftContext(null);},
                  },
                  h("option", { value: "" }, "No run selected"),
                  ...asArray(project.runs).map((r) =>
                    h(
                      "option",
                      { key: r.id, value: r.id },
                      `${r.id.slice(0, 8)} · ${label(r.status)}`,
                    ),
                  ),
                ),
            ),
            project && h(ResearchExplorer,{files:evidenceFiles(project),preview,selectedStage:selectedStage || run?.stage || project.stage,onOpen:f=>open(f.path,f.sha256,undefined,f.runId),onAttach:attachFile}),
          ),
          h(
            "main",
            { className: "rs-main" },
            h("div",{className:"rs-document-tabs","aria-label":"Open documents"},
              h("button",{"aria-current":!preview,onClick:closeSource},h(ResearchIcon,{name:"records",size:14}),"Workspace"),
              ...documents.map(d=>h("div",{className:"rs-doc-tab"+(preview?.path===d.path&&preview?.hash===d.hash&&preview?.sourceRunId===d.sourceRunId?" active":""),key:d.path+":"+d.hash+":"+d.sourceRunId},
                h("button",{title:d.path+(d.hash?" · "+d.hash:"")+(d.sourceRunId?" · run "+d.sourceRunId:""),onClick:()=>open(d.path,d.hash,d.line,d.sourceRunId)},h(ResearchIcon,{size:13}),d.path.split("/").pop()),
                h("button",{"aria-label":"Close document "+d.path,onClick:()=>{setDocuments(xs=>xs.filter(x=>x!==d));if(preview?.path===d.path&&preview?.hash===d.hash&&preview?.sourceRunId===d.sourceRunId)closeSource()}},h(ResearchIcon,{name:"close",size:11}))))),
            h("nav",{className:"rs-panel-nav","aria-label":"Research panels"},...tabs.map(t=>h("button",{className:"rs-nav",key:t,"aria-current":view===t,onClick:()=>{setView(t);closeSource();setMobile("report")}},t))),
            h("div", { className: "rs-main-inner" }, content),
          ),
          h(
            "aside",
            { className: "rs-chat", "aria-label": "Research assistant" },
            h(
              "div",
              { className: "rs-chat-head" },
              h("strong", null, "Research assistant"),
              h(
                "details",
                null,
                h("summary", null, "Assistant settings"),
                h(
                  "label",
                  { className: "rs-small" },
                  "Preferred dock width ",
                  h("input", {
                    type: "range",
                    min: 320,
                    max: 500,
                    value: chatWidth,
                    "aria-label": "Assistant dock width",
                    onChange: (e) => setChatWidth(Number(e.target.value)),
                  }),
                ),
              ),
              h(
                "div",
                { className: "rs-small" },
                project
                  ? `Native conversation · ${runId ? `run ${runId.slice(0, 8)}` : "no run selected"}`
                  : "Select or create a project",
              ),
            ),
            h(
              "div",
              { className: "rs-messages" },
              !messages.messages?.length &&
                h(
                  "div",
                  { className: "rs-empty" },
                  project
                    ? "Ask about this project. The assistant can inspect saved evidence."
                    : "Your project conversation will appear here.",
                ),
              messages.hasMore &&
                h(
                  "p",
                  { className: "rs-small" },
                  "Showing the latest conversation window. Earlier messages remain saved in the native chat.",
                ),
              ...asArray(messages.messages).map((m, i) =>
                h(
                  "div",
                  { className: `rs-message ${m.role}`, key: m.id || i },
                  h("strong", null, m.role === "user" ? "You" : "Assistant"),
                  h(RichText, {
                    text:
                      m.role === "user"
                        ? String(m.text || "").replace(
                            /^\[Research context \{[^\n]*\}\]\n/,
                            "",
                          )
                        : m.text,
                    open,
                  }),
                ),
              ),
              messages.streamingText &&
                h(
                  "div",
                  { className: "rs-message" },
                  h("strong", null, "Assistant"),
                  h(RichText, { text: messages.streamingText, open }),
                ),
              ...asArray(messages.tools).map((t, i) =>
                h(
                  "details",
                  { className: "rs-tools", key: t.id || i },
                  h("summary",null,`${t.name}: ${t.status}`),
                  h(Record,{value:t}),
                ),
              ),
              messages.disconnected &&
                h("p", null, "Conversation disconnected. Reconnecting…"),
              messages.error &&
                h("p", null, String(messages.error.message || messages.error)),
            ),
            h(
              "div",
              { className: "rs-compose" },
              h("form",{onSubmit:e=>{e.preventDefault();send()}},
              h(ResearchContext,{context:draftContext,onRemove:()=>{setDraftContext(null);chatKey.current=null}}),
              h("textarea", {
                "aria-label": "Message research assistant",
                placeholder: "Ask about the selected evidence…",
                value: draft,
                disabled: !project || busy,
                onChange: (e) => {
                  if (!draftContext) setDraftContext(contextSnapshot());
                  setDraft(e.target.value);
                  chatKey.current = null;
                },
                onKeyDown: (e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    send();
                  }
                },
              }),
              h(
                "div",
                { className: "rs-row" },
                h(
                  "span",
                  { className: "rs-small" },
                  preview?.path
                    ? `Context: ${preview.path}`
                    : "Enter to send · Shift+Enter for a new line",
                ),
                h("button",{type:"button",className:"rs-attach-selection",disabled:!project || busy,onClick:()=>{setDraftContext(contextSnapshot());chatKey.current=null}},h(ResearchIcon,{name:"attach",size:13}),"Attach selection"),
                messages.running
                  ? h(
                      "button",
                      {
                        type:"button",
                        onClick: () =>
                          api("stop", { projectId: project.id }).catch(
                            showError,
                          ),
                      },
                      "Stop",
                    )
                  : h(
                      "button",
                      {
                        type:"button",
                        className: "rs-primary",
                        disabled: !project || !draft.trim() || busy,
                        onClick: send,
                      },
                      "Send",
                    ),
              ),
              ),
            ),
          ),
        ),
      );
    }
    let pluginContext = {};
    return {
      inject: ["slots", "layout", "sessions", "uiWorkspace"],
      apply(ctx) {
        pluginContext = ctx;
        ctx.slots.inject("sidebar.panellist", () =>
          ctx.slots.register(
            {
              name: "sidebar.panellist",
              id: "research-studio",
              order: 25,
              label: () => "Research Studio",
            },
            function Icon({ size }) {
              return h(
                "span",
                { "aria-hidden": true, style: { fontSize: size } },
                "◈",
              );
            },
          ),
        );
        ctx.slots.inject("main", () =>
          ctx.slots.register({ name: "main", key: "research-studio" }, Studio),
        );
        const subscribe = () => {
          let previous = null,
            live = true,
            generation = 0;
          const check = () => {
            const current = currentResearch(ctx)?.id || null;
            if (current === previous) return;
            previous = current;
            const captured = ++generation;
            if (current)
              queueMicrotask(() => {
                if (
                  live &&
                  captured === generation &&
                  currentResearch(ctx)?.id === current
                )
                  ctx.layout?.selectPanel?.("research-studio");
              });
          };
          check();
          const unsubscribe =
            observeResearch(ctx, check);
          return () => {
            live = false;
            generation++;
            unsubscribe();
          };
        };
        if (ctx.effect) ctx.effect(subscribe);
        else subscribe();
      },
    };
  },
});
