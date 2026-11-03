import fs from "node:fs/promises";
import path from "node:path";
import { createHash } from "node:crypto";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";

const run = promisify(execFile);
const TEMPLATE_HASH =
  "9e280a9ff99be84ad190f5cafe047a1a32c2eeb9ca14232ddceae42d8489c697";
const TEMPLATE = fileURLToPath(
  new URL("./templates/iclr2025_conference.sty", import.meta.url),
);
const SOURCE_URL =
  "https://github.com/ICLR/Master-Template/tree/master/iclr2025";
const sha = (b) => createHash("sha256").update(b).digest("hex");
const escapeTitle = (s) =>
  s.replace(
    /[\\#$%&_{}~^]/g,
    (c) =>
      ({
        "\\": "\\textbackslash{}",
        "#": "\\#",
        $: "\\$",
        "%": "\\%",
        "&": "\\&",
        _: "\\_",
        "{": "\\{",
        "}": "\\}",
        "~": "\\textasciitilde{}",
        "^": "\\textasciicircum{}",
      })[c],
  );
const MATH_COMMANDS = new Set(
  "frac dfrac tfrac sqrt sum prod int iint iiint oint lim log ln exp sin cos tan sinh cosh tanh min max argmin argmax sup inf det gcd cdot times div pm mp le leq ge geq neq ne approx sim simeq equiv propto in notin subset subseteq supset supseteq cup cap emptyset forall exists neg land lor rightarrow leftarrow leftrightarrow mapsto to infty partial nabla ell Re Im alpha beta gamma delta epsilon varepsilon zeta eta theta vartheta iota kappa lambda mu nu xi pi varpi rho varrho sigma varsigma tau upsilon phi varphi chi psi omega Gamma Delta Theta Lambda Xi Pi Sigma Upsilon Phi Psi Omega mathbb mathbf mathrm mathit mathcal mathsf mathtt text operatorname overline underline hat widehat bar vec dot ddot tilde widetilde left right big Big bigg Bigg langle rangle vert Vert ldots cdots vdots ddots quad qquad".split(
    " ",
  ),
);
function safeMath(value) {
  if (
    value.length > 20000 ||
    /\^\^|[%#&\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(value)
  )
    return false;
  const commands = value.match(/\\(?:[A-Za-z]+|[^A-Za-z])/g) ?? [];
  return commands.every(
    (command) =>
      MATH_COMMANDS.has(command.slice(1)) ||
      /^[,;:!{}_$ ]$/.test(command.slice(1)),
  );
}
function sanitizeAst(node, resolveImage) {
  if (Array.isArray(node))
    return node.flatMap((item) => {
      const value = sanitizeAst(item, resolveImage);
      return value && value.__inlineReplacement ? value.nodes : [value];
    });
  if (!node || typeof node !== "object") return node;
  if (node.t === "Image") {
    const target = resolveImage(node.c[2][0]);
    return {
      ...node,
      c: [
        node.c[0],
        sanitizeAst(node.c[1], resolveImage),
        [target, node.c[2][1]],
      ],
    };
  }
  if (node.t === "Math" && !safeMath(node.c[1]))
    throw new Error("Unsafe or unsupported mathematical command");
  if (node.t === "Link")
    return {
      __inlineReplacement: true,
      nodes: [
        ...sanitizeAst(node.c[1], resolveImage),
        { t: "Space" },
        { t: "Str", c: "(" + node.c[2][0] + ")" },
      ],
    };
  return Object.fromEntries(
    Object.entries(node).map(([key, value]) => [
      key,
      sanitizeAst(value, resolveImage),
    ]),
  );
}

/** Render untrusted Markdown using the bundled official ICLR 2025 style.
 * Citation links become inert text; images use supplied registered assets, HTML is rejected, and math commands are allowlisted. */
export async function renderConferenceManuscript({
  content,
  workspace,
  signal,
  templatePath = TEMPLATE,
  assets = [],
}) {
  if (typeof content !== "string" || typeof workspace !== "string")
    throw new TypeError("content and workspace are required");
  const template = {
    name: "ICLR 2025 conference style",
    source: SOURCE_URL,
    sha256: TEMPLATE_HASH,
  };
  const files = [{ path: "manuscript/conference-source.md", content }];
  const done = (status, reason) => {
    const receipt = {
      version: 1,
      status,
      reason: reason ?? null,
      template,
      sourceSha256: sha(content),
      format: "ICLR 2025; Research Studio draft, no submission status implied",
      fontFallback: "phvb replaced by cmssbx10",
      templateOverrides:
        "Review and author labels replaced with Research Studio draft",
      ...(status === "rendered"
        ? {
            pdfSha256: sha(files.find((f) => f.path.endsWith(".pdf")).content),
            texSha256: sha(files.find((f) => f.path.endsWith(".tex")).content),
            assets: files
              .filter((f) => f.path.startsWith("manuscript/conference-assets/"))
              .map((f) => ({ path: f.path, sha256: sha(f.content) })),
          }
        : {}),
    };
    files.push({
      path: "manuscript/render-receipt.json",
      content: JSON.stringify(receipt, null, 2),
    });
    return { status, ...(reason ? { reason } : {}), files, template };
  };
  if (Buffer.byteLength(content) > 1_000_000)
    return done("rejected", "Manuscript exceeds the one-megabyte input limit");
  if (
    /<\/?[A-Za-z][A-Za-z0-9-]*(?:\s[^<>]*?)?\s*\/?>|<!--[\s\S]*?-->|<![A-Z][^>]*>/i.test(
      content,
    )
  )
    return done(
      "rejected",
      "Raw HTML is not supported by the isolated formatter",
    );
  if (!Array.isArray(assets) || assets.length > 100)
    return done("rejected", "At most 100 asset aliases are allowed");
  const aliases = new Map(),
    unique = new Map();
  for (const asset of assets) {
    if (
      !asset ||
      typeof asset.source !== "string" ||
      !asset.source ||
      !Buffer.isBuffer(asset.content) ||
      !["png", "jpg", "pdf"].includes(asset.extension)
    )
      return done("rejected", "Invalid registered figure asset");
    const bytes = asset.content;
    const valid =
      asset.extension === "png"
        ? bytes.subarray(0, 8).equals(Buffer.from("89504e470d0a1a0a", "hex"))
        : asset.extension === "jpg"
          ? bytes.subarray(0, 3).equals(Buffer.from("ffd8ff", "hex"))
          : bytes.subarray(0, 5).equals(Buffer.from("%PDF-"));
    if (!valid)
      return done("rejected", "Registered figure has invalid file signature");
    const key = `${asset.extension}:${sha(bytes)}`;
    if (aliases.has(asset.source) && aliases.get(asset.source) !== key)
      return done("rejected", "Conflicting registered figure aliases");
    aliases.set(asset.source, key);
    if (!unique.has(key))
      unique.set(key, { bytes, extension: asset.extension });
  }
  if (
    unique.size > 50 ||
    [...unique.values()].reduce((n, asset) => n + asset.bytes.length, 0) >
      20_000_000
  )
    return done(
      "rejected",
      "Registered figures exceed the asset count or size limit",
    );
  const used = new Map();
  function resolveImage(source) {
    const key = aliases.get(source);
    if (!key)
      throw new Error("Figure source is not in the registered asset allowlist");
    if (!used.has(key))
      used.set(key, {
        ...unique.get(key),
        path: `conference-assets/figure-${used.size + 1}.${unique.get(key).extension}`,
      });
    return used.get(key).path;
  }
  const match = /^#\s+([^\n]+)\s*$/m.exec(content);
  if (!match || match[1].length > 300)
    return done(
      "rejected",
      "A level-one title of at most 300 characters is required",
    );
  let style;
  try {
    style = await fs.readFile(templatePath);
  } catch {
    return done("unavailable", "Bundled ICLR 2025 style is unavailable");
  }
  if (sha(style) !== TEMPLATE_HASH)
    return done(
      "unavailable",
      "ICLR 2025 style checksum does not match the pinned template",
    );
  let dir;
  try {
    await fs.mkdir(workspace, { recursive: true });
    dir = await fs.mkdtemp(path.join(workspace, ".conference-render-"));
    // The host may lack Helvetica's phvb font; use the bundled TeX system's Computer Modern equivalent.
    await fs.writeFile(
      path.join(dir, "iclr2025_conference.sty"),
      style
        .toString("utf8")
        .replace("phvb at 8pt", "cmssbx10 at 8pt")
        .replace(
          "Anonymous authors\\\\Paper under double-blind review",
          "Research Studio draft",
        ),
    );
    const body =
      content.slice(0, match.index) +
      content.slice(match.index + match[0].length);
    await fs.writeFile(path.join(dir, "body.md"), body);
    const env = {
      PATH: "/usr/bin:/bin",
      HOME: dir,
      TMPDIR: dir,
      TEXMFOUTPUT: dir,
      openin_any: "p",
      openout_any: "p",
    };
    const opts = {
      cwd: dir,
      env,
      signal,
      timeout: 30000,
      maxBuffer: 2_000_000,
      encoding: "utf8",
    };
    const parsed = await run(
      "/usr/bin/pandoc",
      [
        "--sandbox",
        "--from=markdown-raw_tex-raw_html-raw_attribute-yaml_metadata_block",
        "--to=json",
        "body.md",
      ],
      opts,
    );
    let ast;
    try {
      ast = sanitizeAst(JSON.parse(parsed.stdout), resolveImage);
    } catch (error) {
      return done("rejected", error.message);
    }
    if (used.size) await fs.mkdir(path.join(dir, "conference-assets"));
    for (const item of used.values())
      await fs.writeFile(path.join(dir, item.path), item.bytes);
    await fs.writeFile(path.join(dir, "body.json"), JSON.stringify(ast));
    const converted = await run(
      "/usr/bin/pandoc",
      [
        "--sandbox",
        "--from=json",
        "--to=latex",
        "--shift-heading-level-by=-1",
        "--no-highlight",
        "body.json",
      ],
      opts,
    );
    const latexBody = converted.stdout.replace(
      /\\section\{Abstract\}(?:\\label\{[^}]*\})?\s*([\s\S]*?)(?=\\section\{|$)/i,
      (_, text) => `\\begin{abstract}\n${text.trim()}\n\\end{abstract}\n\n`,
    );
    const tex = `\\documentclass{article}\n\\usepackage{iclr2025_conference}\n\\usepackage[T1]{fontenc}\n\\usepackage{url}\n\\usepackage{longtable,booktabs,array}\n\\usepackage{graphicx,amsmath,amssymb}\n\\setkeys{Gin}{width=\\linewidth,height=0.7\\textheight,keepaspectratio}\n\\providecommand{\\pandocbounded}[1]{#1}\n\\usepackage{hyperref}\n\\providecommand{\\tightlist}{\\setlength{\\itemsep}{0pt}\\setlength{\\parskip}{0pt}}\n\\fancyhead{}\n\\lhead{Research Studio draft — ICLR 2025 format}\n\\title{${escapeTitle(match[1].trim())}}\n\\author{Research Studio}\n\\begin{document}\n\\maketitle\n${latexBody}\n\\end{document}\n`;
    // pdfLaTeX's default input encoding handles this stable header without a Unicode dash.
    const safeTex = tex.replace("draft — ICLR", "draft - ICLR");
    await fs.writeFile(path.join(dir, "conference.tex"), safeTex);
    await run(
      "/usr/bin/pdflatex",
      [
        "-no-shell-escape",
        "-interaction=nonstopmode",
        "-halt-on-error",
        "conference.tex",
      ],
      opts,
    );
    const pdf = await fs.readFile(path.join(dir, "conference.pdf"));
    if (
      pdf.length > 20_000_000 ||
      !pdf.subarray(0, 5).equals(Buffer.from("%PDF-"))
    )
      throw new Error("Invalid or oversized PDF");
    files.push(
      { path: "manuscript/conference.tex", content: safeTex },
      { path: "manuscript/conference.pdf", content: pdf },
    );
    for (const item of used.values())
      files.push({ path: `manuscript/${item.path}`, content: item.bytes });
    return done("rendered");
  } catch (error) {
    if (signal?.aborted) throw error;
    return done(
      "unavailable",
      "Conference rendering failed or required system tools are unavailable",
    );
  } finally {
    if (dir) await fs.rm(dir, { recursive: true, force: true });
  }
}
