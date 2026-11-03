import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { renderConferenceManuscript } from "../src/manuscript.js";
const exec = promisify(execFile);
const content =
  "# Practical Research Method\n\n## Abstract\n\nA concise abstract explains the scientific question and its result.\n\n## Introduction\n\nWe introduce a measured and carefully limited research contribution.\n\n## Method\n\nThe method compares a baseline and a revised candidate.\n\n## Results\n\nWe report the measured results and their limitations.\n\n## References\n\nReference material appears in this section.\n";
async function workspace(t) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "manuscript-test-"));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  return dir;
}
test("renders official ICLR format PDF with honest draft header and real title", async (t) => {
  const dir = await workspace(t);
  const result = await renderConferenceManuscript({ content, workspace: dir });
  assert.equal(result.status, "rendered", result.reason);
  const pdf = result.files.find((f) => f.path === "manuscript/conference.pdf");
  assert.ok(pdf);
  assert.ok(
    Buffer.from(pdf.content).subarray(0, 5).equals(Buffer.from("%PDF-")),
  );
  const file = path.join(dir, "result.pdf");
  await fs.writeFile(file, pdf.content);
  const text = (await exec("pdftotext", [file, "-"])).stdout;
  assert.match(text, /Practical Research Method/);
  assert.match(text, /Abstract/);
  assert.match(text, /Research Studio draft/);
  assert.doesNotMatch(
    text,
    /Under review as a conference paper|Paper under double-blind review/,
  );
  assert.match(
    result.files.find((f) => f.path.endsWith(".tex")).content,
    /\\begin\{abstract\}/,
  );
  const receipt = JSON.parse(
    result.files.find((f) => f.path === "manuscript/render-receipt.json")
      .content,
  );
  assert.equal(receipt.status, "rendered");
  assert.match(receipt.template.sha256, /^[0-9a-f]{64}$/);
  assert.match(receipt.pdfSha256, /^[0-9a-f]{64}$/);
});
test("rejects TeX injection and external images while retaining source", async (t) => {
  const dir = await workspace(t);
  for (const text of [
    "# A\n![image](/etc/passwd)",
    '# A\n<img src="file:///etc/passwd">',
  ]) {
    const r = await renderConferenceManuscript({
      content: text,
      workspace: dir,
    });
    assert.equal(r.status, "rejected");
    assert.equal(
      r.files.find((f) => f.path === "manuscript/conference-source.md").content,
      text,
    );
    assert.ok(!r.files.some((f) => f.path.endsWith(".pdf")));
  }
});
test("reports unavailable instead of inventing PDF when template is missing", async (t) => {
  const dir = await workspace(t);
  const r = await renderConferenceManuscript({
    content,
    workspace: dir,
    templatePath: path.join(dir, "missing.sty"),
  });
  assert.equal(r.status, "unavailable");
  assert.ok(!r.files.some((f) => f.path.endsWith(".pdf")));
  assert.ok(r.files.some((f) => f.path.endsWith("source.md")));
});
test("renders a Markdown results table", async (t) => {
  const dir = await workspace(t);
  const text = content.replace(
    "We report the measured results and their limitations.",
    "We report the measured results and their limitations.\n\n| Model | Score |\n|-------|------:|\n| A | 0.5 |",
  );
  const r = await renderConferenceManuscript({ content: text, workspace: dir });
  assert.equal(r.status, "rendered", r.reason);
});
test("renders citation links as inert text and permits common equations and punctuation in titles", async (t) => {
  const dir = await workspace(t);
  const text =
    "# A&B_v2\n\n## Abstract\n\nSee [Study One](https://example.org/paper?q=x&v=2) and $\\frac{x}{2}$ for context.\n\n## Method\n\n$$\\sum_{i=1}^{n} x_i = \\sqrt{n}$$\n";
  const r = await renderConferenceManuscript({ content: text, workspace: dir });
  assert.equal(r.status, "rendered", r.reason);
  const pdf = path.join(dir, "paper.pdf");
  await fs.writeFile(pdf, r.files.find((f) => f.path.endsWith(".pdf")).content);
  const output = (await exec("pdftotext", [pdf, "-"])).stdout;
  assert.match(output, /A&B_v2/);
  assert.match(output, /Study One/);
  assert.match(output, /example\.org/);
});
test("rejects dangerous and unknown commands within math", async (t) => {
  const dir = await workspace(t);
  for (const math of [
    "$\\input{/etc/passwd}$",
    "$\\write18{bad}$",
    "$x^^5cinput$",
    "$\\foobar{x}$",
  ]) {
    const r = await renderConferenceManuscript({
      workspace: dir,
      content: "# Safe\n\n## Abstract\n\n" + math,
    });
    assert.equal(r.status, "rejected", math);
    assert.ok(!r.files.some((f) => f.path.endsWith(".pdf")));
  }
});

test("outside math TeX-like text is escaped and cannot read files", async (t) => {
  const dir = await workspace(t);
  const r = await renderConferenceManuscript({
    workspace: dir,
    content:
      "# Safe Title\n\n## Abstract\n\nLiteral \\input{/etc/passwd} remains inert.",
  });
  assert.equal(r.status, "rendered", r.reason);
  const tex = r.files.find((f) => f.path.endsWith(".tex")).content;
  assert.doesNotMatch(tex, /\\input\{\/etc\/passwd\}/);
});

test("renders multi-line display equations", async (t) => {
  const dir = await workspace(t);
  const r = await renderConferenceManuscript({
    workspace: dir,
    content:
      "# Multi Line\n\n## Abstract\n\n$$\\sum_{i=1}^{n} x_i\n= \\frac{n}{2}$$",
  });
  assert.equal(r.status, "rendered", r.reason);
});
test("renders an explicitly supplied image and exports a portable asset", async (t) => {
  const dir = await workspace(t);
  const png = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
    "base64",
  );
  const r = await renderConferenceManuscript({
    workspace: dir,
    content:
      "# Image Example\n\n## Abstract\n\nThe following registered figure shows a pixel.\n\n![A pixel](figures/pixel.png)",
    assets: [{ source: "figures/pixel.png", content: png, extension: "png" }],
  });
  assert.equal(r.status, "rendered", r.reason);
  const asset = r.files.find(
    (f) => f.path === "manuscript/conference-assets/figure-1.png",
  );
  assert.ok(asset);
  assert.deepEqual(asset.content, png);
  assert.equal(
    JSON.parse(
      r.files.find((f) => f.path.endsWith("render-receipt.json")).content,
    ).assets.length,
    1,
  );
  assert.match(
    r.files.find((f) => f.path.endsWith(".tex")).content,
    /conference-assets\/figure-1\.png/,
  );
});
test("rejects a figure absent from the asset allowlist", async (t) => {
  const dir = await workspace(t);
  const r = await renderConferenceManuscript({
    workspace: dir,
    content: "# Figure\n\n![no](https://invalid.example/image.png)",
    assets: [],
  });
  assert.equal(r.status, "rejected");
  assert.match(r.reason, /image|figure|asset/i);
});
test("renders mathbb and strict inequality as math", async (t) => {
  const dir = await workspace(t);
  const r = await renderConferenceManuscript({
    workspace: dir,
    content:
      "# Math Example\n\n## Abstract\n\nFor $x<y$ and $x\\in\\mathbb{R}$ the claim holds.",
  });
  assert.equal(r.status, "rendered", r.reason);
});
test("rejects forged file signatures and conflicting asset aliases", async (t) => {
  const dir = await workspace(t);
  const content = "# Assets\n\n![x](a.png)";
  const invalid = await renderConferenceManuscript({
    workspace: dir,
    content,
    assets: [
      {
        source: "a.png",
        extension: "png",
        content: Buffer.from("not an image"),
      },
    ],
  });
  assert.equal(invalid.status, "rejected");
  assert.match(invalid.reason, /signature/);
  const png = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
    "base64",
  );
  const conflict = await renderConferenceManuscript({
    workspace: dir,
    content,
    assets: [
      { source: "a.png", extension: "png", content: png },
      {
        source: "a.png",
        extension: "png",
        content: Buffer.concat([png, Buffer.from("x")]),
      },
    ],
  });
  assert.equal(conflict.status, "rejected");
  assert.match(conflict.reason, /conflicting/i);
});
