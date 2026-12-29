// The shell around a page, the forms of Markdown a repository may use, and the pages that gather what all
// repositories write alike. Built from made-up repositories, like build.test.mjs.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, before, test } from 'node:test';
import { build, tabLabel } from '../src/build.mjs';

const BETA_TABS = ['Overview', 'Glossary', 'AI protocol', 'Processes'];
import { helpHeadings, pictureSize } from '../src/render.mjs';
import { tablesOf, textOf } from '../src/scenes.mjs';

let work;
let dist;
let out;

function repo(name, files) {
  const dir = join(work, 'repos', name);
  for (const [path, data] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, path)), { recursive: true });
    writeFileSync(join(dir, path), data);
  }
  execFileSync('git', ['-C', dir, 'init', '-q']);
  execFileSync('git', ['-C', dir, 'add', '-A']);
}

// the first bytes of a PNG that is 40 wide and 30 high
const png = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13]),
  Buffer.from('IHDR', 'latin1'),
  Buffer.from([0, 0, 0, 40, 0, 0, 0, 30, 8, 6, 0, 0, 0]),
]);

const glossaryOf = (extra, more = '') =>
  `# Glossary\n\n## Terms\n\n| Term | Meaning here | More |\n| --- | --- | --- |\n| Buffer | The text Neovim holds in memory. | ${more} |\n${extra}`;

const page = (url) => readFileSync(join(dist, url, 'index.html'), 'utf8');

before(async () => {
  work = mkdtempSync(join(tmpdir(), 'docs-scenes-'));
  dist = join(work, 'dist');
  repo('alpha', {
    'README.md': [
      '---\ntitle: not text\n---',
      '# Alpha',
      'A tool that does one thing and says so in a sentence long enough to be a summary.',
      '> [!WARNING]\n> Mind the gap.',
      '- [x] done\n- [ ] open',
      '```lua\n---@class Alpha.Config\n---@field depth number\nlocal depth = 1\n```',
      '```mermaid\nflowchart LR\n  a --> b\n```',
      '![shot](docs/shot.png) [paper](docs/paper.pdf) [guide](docs/guide.md)',
      '<input type="text" name="q"> <video src="https://example.com/x.mp4"></video>',
      '<div class="shell status">dressed</div> <span class="btn hljs-x">up</span> <a class="tab" href="docs/guide.md">as</a>',
      '<video src="docs/clip.mp4" autoplay></video>',
      '## First part',
      '## Second part',
    ].join('\n\n'),
    'docs/guide.md': '# Guide\n\nBack to [the start](../README.md).\n',
    'docs/shot.png': png,
    'docs/paper.pdf': '%PDF-1.4',
    'docs/clip.mp4': 'mp4',
    'docs/GLOSSARY.md': glossaryOf(
      '| Alpha word | Only alpha says this. | |\n',
      '[guide](guide.md)',
    ),
    'docs/BINDINGS.md':
      '# Bindings\n\n## Keymaps\n\n| lhs | mode | action | desc |\n| --- | --- | --- | --- |\n| `<leader>a` | n | open | Open the thing |\n\n## User commands\n\n| Command | Args | Description |\n| --- | --- | --- |\n| `:Alpha` | `open` | Opens it |\n',
    'docs/configuration.md':
      '# Configuration\n\n| Key | Type | Default | What it does |\n| --- | --- | --- | --- |\n| `depth` | `number` | `2` | How deep it looks |\n\n| Key | Meaning |\n| --- | --- |\n| x | not an option |\n',
    'docs/health.md':
      '# Health\n\n| Line | Means |\n| --- | --- |\n| `alpha: ok` | Everything was found |\n',
    'docs/WORKFLOW.md':
      '# Workflow\n\nHow the tool is meant to be used, from the first start to the daily round.\n\n## Start it\n\ntext\n\n## Use it\n\ntext\n',
    'doc/alpha.txt':
      '*alpha.txt*  Help\n\n==============================================================================\nINTRODUCTION                                                *alpha-intro*\n\ntext\n\n------------------------------------------------------------------------------\nDetails                                                   *alpha-details*\n',
  });
  repo('beta', {
    'README.md': '# Beta\n\nSee [alpha](https://github.com/me/alpha/blob/main/docs/guide.md).\n',
    'docs/GLOSSARY.md': glossaryOf('| Beta word | Only beta says this. | |\n'),
    'docs/PROCESSES.md': '# What runs\n\nOne process.\n',
    'docs/AI-PROTOCOL.md': '# The protocol\n\nWords.\n',
    'docs/deep/NOTES.md': '# Notes\n\nNo tab for a folder below.\n',
  });
  out = await build({
    reposDir: join(work, 'repos'),
    dist,
    allow: {
      owner: 'me',
      groups: ['Tools', 'Unused'],
      repos: [
        { name: 'alpha', group: 'Tools' },
        { name: 'beta', group: 'Tools' },
      ],
    },
    deny: ['hush.nvim'],
    baseline: [],
    built: '2026-01-02',
    search: false,
    log: () => {},
  });
});

after(() => rmSync(work, { recursive: true, force: true }));

test('nothing is dead in the made-up repositories', () => {
  assert.deepEqual(out.fresh, []);
});

test('the shell names the place, the main pages, the file and the day of the build', () => {
  const guide = page('r/alpha/docs/guide');
  assert.match(guide, /<a class="r" href="\/" aria-current="page">/);
  assert.match(guide, /<nav class="strip" aria-label="Main pages of alpha">/);
  for (const label of [
    'Overview',
    'Configuration',
    'Keys',
    'Workflow',
    'Health',
    'Glossary',
    'Help',
  ])
    assert.match(guide, new RegExp(`<a class="tab" href="[^"]*">${label}</a>`));
  assert.match(page('r/alpha'), /<a class="tab" href="\/r\/alpha\/" aria-current="page">Overview</);
  assert.match(guide, /<span class="st"><code>docs\/guide\.md<\/code><\/span>/);
  assert.match(guide, /Built 2026-01-02/);
  assert.match(guide, /github\.com\/me\/alpha\/blob\/main\/docs\/guide\.md" rel="noreferrer">/);
});

test('the panel of a page holds its outline and its links in both directions', () => {
  const readme = page('r/alpha');
  assert.match(readme, /<ul class="toc"><li class="lvl-2"><a href="#first-part">First part</);
  assert.match(readme, /<summary>Refers to \(1\)<\/summary>/);
  assert.match(page('r/alpha/docs/guide'), /<summary>What links here \(3\)<\/summary>/);
  assert.match(page('r/alpha/docs/guide'), /<span class="from">beta<\/span>/);
});

test('the page list of a repository is one section a folder, open where the reader is', () => {
  const guide = page('r/alpha/docs/guide');
  assert.match(guide, /<details open><summary>Documentation <span class="n">6<\/span>/);
  assert.match(guide, /<a href="\/r\/alpha\/docs\/guide\/" aria-current="page">Guide<\/a>/);
  assert.match(guide, /<summary>Vim help <span class="n">1<\/span>/);
});

test('every page carries the icons and the manifest, and the files are there', () => {
  const html = page('about');
  for (const [, href] of html.matchAll(
    /<link rel="(?:icon|apple-touch-icon|manifest)" href="([^"]+)"/g,
  ))
    assert.ok(existsSync(join(dist, href)), href);
  assert.equal([...html.matchAll(/<link rel="(?:icon|apple-touch-icon|manifest)"/g)].length, 4);
  const manifest = JSON.parse(readFileSync(join(dist, 'site.webmanifest'), 'utf8'));
  for (const icon of manifest.icons) assert.ok(existsSync(join(dist, icon.src)), icon.src);
  assert.ok(manifest.icons.some((icon) => icon.purpose === 'maskable'));
});

test('front matter is not text, a task list has boxes, an alert has its name', () => {
  const readme = page('r/alpha');
  assert.doesNotMatch(readme, /not text/);
  assert.match(readme, /<li class="task"><input type="checkbox" disabled checked \/> done<\/li>/);
  assert.match(readme, /<li class="task"><input type="checkbox" disabled \/> open<\/li>/);
  assert.match(
    readme,
    /<blockquote class="alert alert-warning">\s*<p><strong class="alert-title">Warning</,
  );
});

test('code names its language and is highlighted; an unknown one stays plain', () => {
  const readme = page('r/alpha');
  assert.match(readme, /<pre tabindex="0" data-lang="lua"><code><span class="hljs-comment">---/);
  assert.match(
    readme,
    /<span class="hljs-doctag">@class<\/span> <span class="hljs-title">Alpha\.Config</,
  );
  assert.match(readme, /<pre tabindex="0" data-lang="mermaid"><code>flowchart LR/);
});

test('a picture knows its size, a PDF and a film of the repository are served by the site', () => {
  const readme = page('r/alpha');
  assert.match(
    readme,
    /<img src="\/_img\/alpha\/docs\/shot\.png" alt="shot" loading="lazy" width="40" height="30"/,
  );
  assert.match(readme, /<a href="\/_files\/alpha\/docs\/paper\.pdf">paper<\/a>/);
  assert.match(
    readme,
    /<video src="\/_files\/alpha\/docs\/clip\.mp4" controls preload="metadata">/,
  );
  assert.ok(existsSync(join(dist, '_files/alpha/docs/paper.pdf')));
  assert.ok(existsSync(join(dist, '_files/alpha/docs/clip.mp4')));
  assert.deepEqual(pictureSize(join(work, 'repos/alpha/docs/shot.png')), { width: 40, height: 30 });
  assert.equal(pictureSize(join(work, 'repos/alpha/docs/paper.pdf')), null);
});

test('no form field of a repository, no film from another host, no film that starts by itself', () => {
  const readme = page('r/alpha');
  assert.doesNotMatch(readme, /name="q"|type="text"/);
  assert.doesNotMatch(readme, /example\.com/);
  assert.doesNotMatch(readme, /autoplay/);
});

test('a repository cannot give its text a class of the page frame', () => {
  const readme = page('r/alpha');
  assert.match(
    readme,
    /<div>dressed<\/div> <span class="hljs-x">up<\/span> <a href="\/r\/alpha\/docs\/guide\/">as<\/a>/,
  );
});

test('a heading links to itself, the title of the page does not', () => {
  const readme = page('r/alpha');
  assert.match(
    readme,
    /<h2 id="first-part">First part <a class="anchor" aria-label="Link to this section" data-pagefind-ignore href="#first-part">#<\/a><\/h2>/,
  );
  assert.doesNotMatch(readme, /<h1[^>]*>[^<]*<a class="anchor"/);
});

test('a help file has its sections in the outline', () => {
  assert.deepEqual(helpHeadings('x\n====================\nINTRO   *a*  *a-intro*\n'), [
    { level: 2, text: 'INTRO', id: 'a-intro' },
  ]);
  const help = page('r/alpha/help/alpha');
  assert.match(help, /<li class="lvl-2"><a href="#alpha-intro">INTRODUCTION<\/a>/);
  assert.match(help, /<li class="lvl-3"><a href="#alpha-details">Details<\/a>/);
  assert.match(help, /<b id="alpha-intro">/);
});

test('the glossary writes a shared meaning once and names every repository that gives it', () => {
  const glossary = page('glossary');
  assert.equal([...glossary.matchAll(/<dt>Buffer<\/dt>/g)].length, 1);
  assert.match(
    glossary,
    /The text Neovim holds in memory\. <span class="more"><a href="\/r\/alpha\/docs\/guide\/">guide<\/a><\/span> <span class="where"><a class="chip" href="\/r\/alpha\/docs\/GLOSSARY\/">alpha<\/a> <a class="chip" href="\/r\/beta\/docs\/GLOSSARY\/">beta<\/a>/,
  );
  assert.match(glossary, /<dt>Alpha word<\/dt>/);
  assert.match(glossary, /<a class="tab" href="#l-B">B <span class="n">2<\/span><\/a>/);
  assert.match(page(''), /<b>3<\/b>glossary terms/);
});

test('keys and commands of the binding pages stand in one table each', () => {
  const keys = page('keys');
  assert.match(
    keys,
    /<td class="key"><code>&lt;leader&gt;a<\/code><\/td><td>n<\/td><td>open <span class="sep">·<\/span> Open the thing<\/td><td><a class="chip" href="\/r\/alpha\/docs\/BINDINGS\/">alpha<\/a>/,
  );
  assert.doesNotMatch(keys, /:Alpha/);
  const commands = page('keys/commands');
  assert.match(
    commands,
    /<td class="key"><code>:Alpha<\/code><\/td><td><code>open<\/code><\/td><td>Opens it<\/td>/,
  );
  assert.match(
    commands,
    /<a class="tab" href="\/keys\/commands\/" aria-current="page">Commands <span class="n">1</,
  );
});

test('options and health lines are gathered the same way; a table without a default is no option table', () => {
  const options = page('keys/options');
  assert.match(
    options,
    /<td class="key"><code>depth<\/code><\/td><td><code>number<\/code><\/td><td><code>2<\/code><\/td><td>How deep it looks<\/td><td><a class="chip" href="\/r\/alpha\/docs\/configuration\/">alpha<\/a>/,
  );
  assert.doesNotMatch(options, /not an option/);
  assert.match(options, /aria-current="page">Options <span class="n">1</);
  const health = page('keys/health');
  assert.match(
    health,
    /<td class="key"><code>alpha: ok<\/code><\/td><td>Everything was found<\/td>/,
  );
  assert.match(page('keys'), /<a class="tab" href="\/keys\/health\/">Health <span class="n">1</);
});

test('a repository with file names of its own gets tabs from the files of docs/', () => {
  assert.equal(tabLabel('AI-PROTOCOL'), 'AI protocol');
  assert.equal(tabLabel('PROCESSES'), 'Processes');
  assert.equal(tabLabel('quick_start'), 'Quick start');
  const strip = (html) =>
    html.slice(
      html.indexOf('<nav class="strip"'),
      html.indexOf('</nav>', html.indexOf('<nav class="strip"')),
    );
  const tabs = [...strip(page('r/beta')).matchAll(/class="tab"[^>]*>([^<]*)</g)].map((m) =>
    m[1].trim(),
  );
  assert.deepEqual(tabs, BETA_TABS);
  // the known names come first and keep their labels; nothing is listed twice
  const alpha = [...strip(page('r/alpha')).matchAll(/class="tab"[^>]*>([^<]*)</g)].map((m) =>
    m[1].trim(),
  );
  assert.equal(new Set(alpha).size, alpha.length);
  assert.equal(alpha[0], 'Overview');
});

test('a workflow is a path of its sections, on the gathered page and on its own', () => {
  const flows = page('workflows');
  assert.match(
    flows,
    /<h3><a href="\/r\/alpha\/docs\/WORKFLOW\/">alpha<\/a><\/h3><p>How the tool is meant to be used/,
  );
  assert.match(
    flows,
    /<ol class="path"><li><a href="\/r\/alpha\/docs\/WORKFLOW\/#start-it">Start it<\/a><\/li><li>/,
  );
  // an area without a workflow gets no tab and no heading
  assert.doesNotMatch(flows, /class="(tab|group)"[^>]*>Unused/);
  const own = page('r/alpha/docs/WORKFLOW');
  assert.match(own, /<div class="doc scene-workflow">/);
  assert.match(own, /data-pagefind-filter="kind">workflow</);
  assert.match(own, /data-pagefind-filter="repository">alpha</);
});

test('a place without anything to show is not in the rail', async () => {
  const bare = join(work, 'bare');
  await build({
    reposDir: join(work, 'repos'),
    dist: bare,
    allow: { owner: 'me', groups: ['Tools'], repos: [{ name: 'beta', group: 'Tools' }] },
    only: ['beta'],
    deny: ['hush.nvim'],
    baseline: [],
    search: false,
    log: () => {},
  });
  const html = readFileSync(join(bare, 'index.html'), 'utf8');
  assert.doesNotMatch(html, /href="\/workflows\/"|href="\/keys\/"/);
  assert.match(html, /href="\/glossary\/"/);
  assert.ok(!existsSync(join(bare, 'workflows')));
});

test('tables are read from a rendered page, links to the page itself made whole', () => {
  const html =
    '<table><thead><tr><th>A &amp; B</th><th align="left">C</th></tr></thead><tbody><tr><td><a href="#x">one</a></td><td>two</td></tr></tbody></table>';
  assert.deepEqual(tablesOf(html, '/p/'), [
    { head: ['A & B', 'C'], rows: [['<a href="/p/#x">one</a>', 'two']] },
  ]);
  assert.equal(textOf('<code>&lt;leader&gt;a</code>  <b>x</b>'), '<leader>a x');
});
