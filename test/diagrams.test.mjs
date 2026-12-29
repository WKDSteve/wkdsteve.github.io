// Mermaid diagrams: the cleaning of the drawn SVG and its last guard (the cases of the wkd repository, where this
// module comes from), and what a page shows for a block, a file and a source that cannot be drawn.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, before, test } from 'node:test';
import { build } from '../src/build.mjs';
import {
  cleanSvg,
  DIAGRAM_MAX_BYTES,
  diagramFigure,
  renderMermaid,
  tidyText,
  unsafePart,
} from '../src/diagrams.mjs';

const RAW = `<?xml version="1.0"?><!-- made by a renderer -->
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120.4 80.2" width="120.4" height="80.2" style="--bg:#fff">
<style>@import url('https://fonts.googleapis.com/css2?family=Inter');</style>
<defs><marker id="arrowhead"><polygon points="0 0"/></marker><g id="commit"/></defs>
<script>alert(1)</script><foreignObject><div>html</div></foreignObject>
<rect fill="var(--_node-fill)" style="stroke:red" onclick="x()" data-from="a"/>
<line marker-end="url(#arrowhead)" onload='y()'/><use href="#commit"/><a href="https://example.org"><text>t</text></a>
</svg>`;

test('cleanSvg drops <style>, style attributes, scripts, handlers, outside links and the renderer data', () => {
  const { svg } = cleanSvg(RAW, 'dg-x');
  assert.doesNotMatch(
    svg,
    /<style|\sstyle=|fonts\.googleapis|<\?xml|<!--|<script|foreignObject|onclick|onload|example\.org|data-/,
  );
  assert.equal(unsafePart(svg), null);
  // the colours stay as var() references for the stylesheet of the page
  assert.match(svg, /fill="var\(--_node-fill\)"/);
  assert.match(svg, /^<svg\b/);
});

test('cleanSvg prefixes every id and every reference to one', () => {
  const { svg } = cleanSvg(RAW, 'dg-x');
  assert.match(svg, /id="dg-x-arrowhead"/);
  assert.match(svg, /id="dg-x-commit"/);
  assert.match(svg, /url\(#dg-x-arrowhead\)/);
  assert.match(svg, /href="#dg-x-commit"/);
  assert.doesNotMatch(svg, /id="(arrowhead|commit)"/);
});

test('cleanSvg reads the size from the viewBox and rounds the attributes up, commas included', () => {
  const { svg, width, height } = cleanSvg(RAW, 'dg-x');
  assert.deepEqual([width, height], [121, 81]);
  assert.match(svg, /<svg[^>]* width="121" height="81"/);
  const comma = cleanSvg('<svg viewBox="0,0,100.2,50" width="100.2" height="50"></svg>', 'dg');
  assert.deepEqual([comma.width, comma.height], [101, 50]);
  assert.match(comma.svg, /<svg[^>]* width="101" height="50"/);
});

test('cleanSvg drops style in any case and quoting', () => {
  const { svg } = cleanSvg(
    `<svg viewBox="0 0 1 1"><g STYLE="a:b"/><g style='c:d'/><Style>x</Style><SCRIPT>y</SCRIPT></svg>`,
    'dg',
  );
  assert.doesNotMatch(svg, /style|script/i);
});

test("cleanSvg points the renderer's --bg and --fg at the diagram's own variables", () => {
  const { svg } = cleanSvg(
    '<svg viewBox="0 0 1 1"><rect fill="var(--bg)"/><text fill="var(--fg)"/><g fill="var(--bg-alt)"/></svg>',
    'dg',
  );
  assert.match(svg, /fill="var\(--_bg\)"/);
  assert.match(svg, /fill="var\(--_text\)"/);
  assert.doesNotMatch(svg, /var\(--(bg|fg)\)/);
  // a longer name that starts the same is not the renderer's
  assert.match(svg, /fill="var\(--bg-alt\)"/);
});

test('unsafePart finds what the cleaning must not let through, and reads markup, not labels', () => {
  for (const bad of [
    '<svg><script src=x>',
    '<svg><style/>',
    '<svg><g onmouseover = "x">',
    '<svg><g STYLE="x">',
    '<svg><a href="javascript:x">',
    '<svg><foreignObject>',
    '<svg><a xlink:href="javascript:x">t</a></svg>',
    // a quoted > does not end the tag: the handler after it is still seen
    '<svg><text title="a>b" onload=x>t</text></svg>',
  ])
    assert.notEqual(unsafePart(bad), null, bad);
  assert.equal(unsafePart('<svg><g data-style="x" font-style="italic"/></svg>'), null);
  assert.equal(unsafePart('<svg><text>style= onclick= javascript:</text></svg>'), null);
});

test('a label that carries markup is drawn as text, never as markup', () => {
  const drawn = renderMermaid(
    'flowchart TD\n  A["<img src=x onerror=alert(1)>"] --> B["<script>alert(2)</script>"]\n',
    'dg-evil',
    () => {},
  );
  assert.ok(drawn, 'a label that only looks like markup costs no diagram');
  assert.equal(unsafePart(drawn.svg), null);
  assert.doesNotMatch(drawn.svg, /<img|<script/i);
  assert.match(drawn.svg, /&lt;img src=x onerror=alert\(1\)&gt;/);
});

test('tidyText drops trailing blanks and runs of empty lines', () => {
  assert.equal(tidyText('a  \n\n\n b \n\n'), 'a\n\n b');
});

test('a source that cannot be drawn, or is too large, gives a warning and stays code', () => {
  const warnings = [];
  assert.equal(
    renderMermaid('this is not mermaid', 'dg-bad', (m) => warnings.push(m)),
    null,
  );
  const big = `flowchart TD\n${'  a --> b\n'.repeat(DIAGRAM_MAX_BYTES / 9 + 1)}`;
  assert.equal(
    renderMermaid(big, 'dg-big', (m) => warnings.push(m)),
    null,
  );
  assert.equal(warnings.length, 2);
  assert.match(warnings[0], /dg-bad not drawn/);
  assert.match(warnings[1], /dg-big not drawn \(the source has more than/);
  assert.equal(
    diagramFigure('not <mermaid>', 'dg-bad', () => {}),
    '<pre tabindex="0" data-lang="mermaid"><code>not &#60;mermaid&#62;</code></pre>',
  );
});

let work;
let dist;
let out;
const page = (url) => readFileSync(join(dist, url, 'index.html'), 'utf8');

before(async () => {
  work = mkdtempSync(join(tmpdir(), 'docs-diagrams-'));
  dist = join(work, 'dist');
  const dir = join(work, 'repos', 'gamma');
  const files = {
    'README.md': [
      '# Gamma',
      'See [the flow](docs/diagrams/flow.mmd).',
      '```mermaid\nflowchart LR\n  one --> two\n```',
      'between',
      '```mermaid\nflowchart LR\n  three --> four\n```',
      '```mermaid\nthis is not mermaid\n```',
    ].join('\n\n'),
    'docs/diagrams/flow.mmd': 'flowchart TD\n  start --> stop\n',
  };
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, path)), { recursive: true });
    writeFileSync(join(dir, path), text);
  }
  execFileSync('git', ['-C', dir, 'init', '-q']);
  execFileSync('git', ['-C', dir, 'add', '-A']);
  out = await build({
    reposDir: join(work, 'repos'),
    dist,
    allow: { owner: 'me', groups: ['Tools'], repos: [{ name: 'gamma', group: 'Tools' }] },
    deny: ['hush.nvim'],
    baseline: [],
    search: false,
    log: () => {},
  });
});

after(() => rmSync(work, { recursive: true, force: true }));

test('a Mermaid block is a picture with its text form and its source; two on a page keep their ids apart', () => {
  const readme = page('r/gamma');
  assert.equal([...readme.matchAll(/<figure class="mermaid">/g)].length, 2);
  assert.match(readme, /<svg role="img" aria-label="Diagram; the same as text follows"/);
  assert.match(readme, /<summary>As text<\/summary><pre tabindex="0">[^<]*one/);
  assert.match(
    readme,
    /<summary>Mermaid source<\/summary><pre tabindex="0" data-lang="mermaid"><code>flowchart LR/,
  );
  const main = readme.slice(readme.indexOf('<main'), readme.indexOf('</main>'));
  const ids = [...main.matchAll(/ id="([^"]+)"/g)].map((m) => m[1]);
  assert.ok(ids.some((id) => id.startsWith('dg-1-')) && ids.some((id) => id.startsWith('dg-2-')));
  assert.equal(new Set(ids).size, ids.length);
  assert.equal(
    unsafePart(
      main
        .slice(main.indexOf('<svg'), main.lastIndexOf('</svg>') + 6)
        .replace(/<\/?(div|figure|details|summary|pre|code|p)\b[^>]*>/g, ''),
    ),
    null,
  );
  // the text between the two blocks stays between the two pictures
  assert.match(readme, /<\/figure>\s*<p>between<\/p>\s*<figure class="mermaid">/);
});

test('a block that cannot be drawn stays code, and the build says where', () => {
  const readme = page('r/gamma');
  assert.match(readme, /<pre tabindex="0" data-lang="mermaid"><code>this is not mermaid/);
  assert.equal(out.warnings.length, 1);
  assert.match(out.warnings[0], /^gamma\/README\.md: diagrams: dg-3 not drawn/);
  assert.deepEqual(out.fresh, []);
});

test('a diagram file is a page of its own, and a link to the file leads to it', () => {
  assert.ok(out.pages.has('/r/gamma/docs/diagrams/flow/'));
  const flow = page('r/gamma/docs/diagrams/flow');
  assert.match(flow, /<h1>Diagram: flow<\/h1><figure class="mermaid">/);
  assert.match(page('r/gamma'), /<a href="\/r\/gamma\/docs\/diagrams\/flow\/">the flow<\/a>/);
});
