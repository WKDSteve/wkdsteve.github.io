// The main pages of a repository at a glance, at the top of its start page. Every repository here is invented.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, before, test } from 'node:test';
import { build, leadOf } from '../src/build.mjs';

test('the lead of a page is its first paragraph that says something, cut at a word', () => {
  assert.equal(leadOf(), '');
  assert.equal(leadOf('<h1>T</h1><p>Short.</p>'), '');
  // a status banner is not what the page is about, and markup does not come along
  assert.equal(
    leadOf(
      '<blockquote><p>Alpha, not released yet, pin a commit if you depend on it.</p></blockquote><p>See it.</p><p>What the page <em>really</em> is about, in one sentence.</p>',
    ),
    'What the page really is about, in one sentence.',
  );
  const long = leadOf(`<p>${'word '.repeat(60)}&amp; more</p>`);
  assert.ok(long.length <= 160, String(long.length));
  assert.match(long, /word…$/);
  // an entity is never cut in half
  assert.doesNotMatch(leadOf(`<p>${'x'.repeat(154)}&amp;&amp; tail of the text</p>`), /&[a-z]*…$/);
});

let work;
let dist;
const page = (url) => readFileSync(join(dist, url, 'index.html'), 'utf8');
const glanceOf = (html) => html.match(/<nav class="glance"[\s\S]*?<\/nav>/)?.[0];

function repo(name, files) {
  const dir = join(work, 'repos', name);
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, path)), { recursive: true });
    writeFileSync(join(dir, path), text);
  }
  execFileSync('git', ['-C', dir, 'init', '-q']);
  execFileSync('git', ['-C', dir, 'add', '-A']);
}

before(async () => {
  work = mkdtempSync(join(tmpdir(), 'docs-glance-'));
  dist = join(work, 'dist');
  repo('full.nvim', {
    'README.md': '# full.nvim\n\nThe README of a repository with several main pages.\n',
    'docs/configuration.md':
      '# Configuration\n\n> A banner that is not the point of this page at all.\n\nEvery option of the setup call, grouped by topic & purpose.\n',
    'docs/usage.md': '# Usage\n\n## First\n\nok\n\n## Second\n\nok\n\n## Third\n\nok\n',
    'docs/quickstart.md': '# Quickstart\n\nok\n',
    'docs/deep/other.md': '# Other\n\nA page that is no main page of the repository at all.\n',
  });
  repo('one.nvim', {
    'README.md': '# one.nvim\n\nA repository with a single page beside its README.\n',
    'docs/usage.md': '# Usage\n\nHow this repository is used, said in one sentence.\n',
  });
  await build({
    reposDir: join(work, 'repos'),
    dist,
    allow: {
      owner: 'me',
      groups: ['All'],
      repos: ['full.nvim', 'one.nvim'].map((name) => ({ name, group: 'All' })),
    },
    deny: ['hush.nvim'],
    baseline: [],
    search: false,
    log: () => {},
  });
});

after(() => rmSync(work, { recursive: true, force: true }));

test('the start page of a repository shows its main pages as tiles, in the order of its tabs', () => {
  const start = page('r/full.nvim');
  const nav = glanceOf(start);
  assert.ok(nav);
  assert.match(
    nav,
    /^<nav class="glance" aria-label="Main pages of full\.nvim" data-pagefind-ignore><ul class="cards">/,
  );
  const tiles = [
    ...nav.matchAll(/<li><a href="([^"]*)">([^<]*)<\/a>(?:<p>([\s\S]*?)<\/p>)?<\/li>/g),
  ].map((m) => m.slice(1));
  assert.deepEqual(tiles, [
    // a page with nothing to quote says nothing
    ['/r/full.nvim/docs/quickstart/', 'Quickstart', undefined],
    // one without a sentence but with sections says how many
    ['/r/full.nvim/docs/usage/', 'Usage', '3 sections'],
    // the banner is skipped; what the page wrote stays text
    [
      '/r/full.nvim/docs/configuration/',
      'Configuration',
      'Every option of the setup call, grouped by topic &amp; purpose.',
    ],
  ]);
  // above what the README says, below its heading only where the README has none of its own
  assert.ok(start.indexOf('<nav class="glance"') < start.indexOf('<p>The README of a repository'));
  // not the start page itself, and no page that is no tab
  assert.doesNotMatch(nav, /href="\/r\/full\.nvim\/"|deep/);
});

test('only the start page has the overview, and one page beside the README is none', () => {
  assert.equal(glanceOf(page('r/full.nvim/docs/usage')), undefined);
  assert.equal(glanceOf(page('r/one.nvim')), undefined);
});

test('on a phone the tiles are names only, two beside each other', () => {
  const sheet = readFileSync(new URL('../src/assets/site.css', import.meta.url), 'utf8');
  const narrow = sheet.slice(sheet.indexOf('@container shell (max-width: 39.99rem) {'));
  assert.match(
    narrow,
    /^@container[^@]*\.glance \.cards \{\s*grid-template-columns: 1fr 1fr;\s*\}\s*\.glance p \{\s*display: none;/,
  );
});
