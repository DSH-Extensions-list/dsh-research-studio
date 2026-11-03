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
      const entries =
        snapshot?.byId instanceof Map
          ? [...snapshot.byId.entries()]
          : Object.entries(snapshot?.byId || {});
      for (const [key, s] of entries)
        if (
          s?.retainedBy?.mainView > 0 &&
          s?.projectionValues?.agentPreset === "research"
        )
          return {
            id: s.id || key,
            cwd: s.projectionValues.cwd || s.cwd || "",
          };
      return null;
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
    function Studio() {
      const ctx = pluginContext;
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
        [chatWidth, setChatWidth] = useState(390);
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
      function showError(e) {
        setError(`${e.code ? e.code + ": " : ""}${e.message || e}`);
      }
      async function list() {
        const v = await api("list");
        setProjects(asArray(v.projects));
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
          ctx.sessions?.list?.subscribe?.(() => {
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
          setPreview({
            ...v,
            line,
            sourceRunId:
              sourceRunId ||
              (matchingRuns.length === 1 ? matchingRuns[0] : undefined),
            url: blobUrl.current,
          });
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
      async function send() {
        if (!draft.trim() || !project || messages.running) return;
        const text = draft.trim();
        const requestId = chatKey.current || id();
        chatKey.current = requestId;
        setBusy(true);
        try {
          await api("chat", {
            projectId: project.id,
            text,
            requestId,
            runId: runId || undefined,
            stage: run?.stage || project.stage,
            artifact: preview?.path || undefined,
            artifactHash: preview?.hash || undefined,
            artifactRevision: preview?.revision,
            artifactLine: preview?.line,
            clientTimeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
          });
          if (selection.current === project.id) {
            setDraft("");
            chatKey.current = null;
            const latest = await api("messages", { projectId: project.id });
            if (selection.current === project.id) setMessages(latest);
          }
        } catch (e) {
          setError(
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
        "Trajectory",
        "Ideas",
        "Experiments",
        "Manuscript",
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
          h("h1", null, view),
          view === "Overview" &&
            h("p", { className: "rs-question" }, project.question),
          h(
            "div",
            { className: "rs-row" },
            h("span", { className: "rs-status" }, label(project.status)),
            h(
              "span",
              { className: "rs-small" },
              `Stage: ${label(project.stage)} · Revision ${project.revision}`,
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
            project.manuscript?.formatting &&
              h(
                "div",
                { className: "rs-box" },
                h("h2", null, "Conference manuscript"),
                h(
                  "p",
                  null,
                  project.manuscript.formatting.status === "rendered"
                    ? "ICLR 2025 format · Research Studio draft"
                    : `PDF ${project.manuscript.formatting.status}: ${project.manuscript.formatting.reason || "See rendering receipt"}`,
                ),
                project.manuscript.formatting.pdf &&
                  openButton(project.manuscript.formatting.pdf),
                openButton(project.manuscript.formatting.receipt),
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
          header,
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
          h("hr", { className: "rs-rule" }),
          body,
        );
      }
      return h(
        "div",
        {
          className: "rs",
          "data-mobile": mobile,
          "data-chat-open": chatOpen,
          style: { "--chat-width": `${chatWidth}px` },
        },
        h("style", null, css),
        h(
          "header",
          { className: "rs-head" },
          h(
            "div",
            { className: "rs-brand" },
            h("span", null, "◈ "),
            "Research Studio",
          ),
          h("span", { className: "rs-spacer" }),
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
                    onChange: (e) => setRunId(e.target.value),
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
            h("div", { className: "rs-rail-title" }, "Workspace"),
            ...tabs.map((t) =>
              h(
                "button",
                {
                  key: t,
                  className: "rs-nav",
                  "aria-current": view === t,
                  onClick: () => {
                    setView(t);
                    setMobile("report");
                  },
                },
                t,
              ),
            ),
            project &&
              h(
                "div",
                null,
                h("div", { className: "rs-rail-title" }, "Evidence"),
                ...Object.entries(
                  filtered(evidenceFiles(project)).reduce((groups, f) => {
                    const group =
                      f.stage || f.kind || f.path?.split("/")[0] || "Other";
                    (groups[group] ||= []).push(f);
                    return groups;
                  }, {}),
                ).map(([group, files]) =>
                  h(
                    "details",
                    { key: group },
                    h("summary", null, label(group)),
                    ...files.map((f) => openButton(f.path, f.sha256, f.runId)),
                  ),
                ),
                !filtered(evidenceFiles(project)).length &&
                  h("div", { className: "rs-small" }, "No files yet"),
              ),
          ),
          h(
            "main",
            { className: "rs-main" },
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
                  "div",
                  { className: "rs-tools", key: t.id || i },
                  `${t.name}: ${t.status}`,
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
              h("textarea", {
                "aria-label": "Message research assistant",
                placeholder: "Ask about the selected evidence…",
                value: draft,
                disabled: !project,
                onChange: (e) => {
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
                messages.running
                  ? h(
                      "button",
                      {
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
            ctx.sessions?.list?.subscribe?.(check) || (() => {});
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
