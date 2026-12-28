// Builds a small site from two made-up repositories. The denied word of these tests is made up too:
// the real list is not part of this repository.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, before, test } from 'node:test';
import { build, scanOutput } from '../src/build.mjs';
import { denyPattern, loadDeny, redact } from '../src/deny.mjs';

const pattern = denyPattern(['hush.nvim']);
let work;
let out;
let dist;

function repo(name, files) {
  const dir = join(work, 'repos', name);
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, path)), { recursive: true });
    writeFileSync(join(dir, path), text);
  }
  execFileSync('git', ['-C', dir, 'init', '-q']);
  execFileSync('git', ['-C', dir, 'add', '-A']);
}

const options = () => ({
  reposDir: join(work, 'repos'),
  dist,
  allow: {
    owner: 'me',
    groups: ['All'],
    repos: [
      { name: 'one', group: 'All' },
      { name: 'two', group: 'All' },
    ],
  },
  deny: ['hush.nvim'],
  baseline: [],
  log: () => {},
});

const page = (url) => readFileSync(join(dist, url, 'index.html'), 'utf8');

before(async () => {
  work = mkdtempSync(join(tmpdir(), 'docs-site-'));
  dist = join(work, 'dist');
  repo('one', {
    'README.md': [
      '# One',
      'See [the guide](docs/guide.md#set-up), [two](https://github.com/me/two) and',
      '[secret](https://github.com/me/hush.nvim). Also hush-nvim and a [ghost](docs/ghost.md).',
      '<script>alert(1)</script> <img src="https://img.shields.io/badge/x.svg" alt="badge">',
      '![shot](docs/shot.png)',
      '## Uses hush.nvim',
      '## Table',
      '## Search',
      '| a |',
      '| - |',
      '| b |',
    ]
      .join('\n\n')
      .replace('| a |\n\n| - |\n\n| b |', '| a |\n| - |\n| b |'),
    'docs/guide.md':
      '# Guide\n\n## Set up\n\n[back](../README.md) [wrong](../README.md#no-such) [code](../lua/x.lua)\n',
    'docs/hush.nvim.md': '# never\n',
    'docs/shot.png': 'png',
    'lua/x.lua': 'return 1\n',
    'CLAUDE.md': '# instructions\n',
    'TESTS/a.md': '# test data\n',
  });
  repo('two', {
    'README.md': '# Two\n\nBack to [one](https://github.com/me/one/blob/main/docs/guide.md).\n',
    'doc/two.txt':
      "*two.txt*  Help\n\nSee |two-intro| and |'quoted'|.\n\n*two-intro*  *'quoted'*\n",
  });
  out = await build(options());
});

after(() => rmSync(work, { recursive: true, force: true }));

test('pages come from README, docs and help, not from instructions or test data', () => {
  assert.deepEqual([...out.pages.keys()].sort(), [
    '/r/one/',
    '/r/one/docs/guide/',
    '/r/two/',
    '/r/two/help/two/',
  ]);
});

test('links stay on the site, with anchors', () => {
  const readme = page('r/one');
  assert.match(readme, /href="\/r\/one\/docs\/guide\/#set-up"/);
  assert.match(readme, /href="\/r\/two\/"/);
  assert.match(page('r/one/docs/guide'), /github\.com\/me\/one\/blob\/main\/lua\/x\.lua/);
});

test('the search can filter by area and kind', () => {
  const help = page('r/two/help/two');
  assert.match(help, /data-pagefind-filter="area">All</);
  assert.match(help, /data-pagefind-filter="kind">help</);
  assert.match(page('r/one'), /data-pagefind-filter="kind">readme</);
  assert.match(page('r/one/docs/guide'), /data-pagefind-filter="kind">docs</);
  assert.match(page('map'), /<option>All<\/option>/);
  for (const kind of ['readme', 'docs', 'help'])
    assert.match(page('map'), new RegExp(`<option value="${kind}">`));
});

test('every page says what links to it', () => {
  assert.match(page('r/one/docs/guide'), /What links here \(2\)/);
});

test('a dead file and a dead anchor are both reported as new', () => {
  assert.deepEqual(out.fresh, [
    'one/README.md -> one/docs/ghost.md',
    'one/docs/guide.md -> one/README.md#no-such',
  ]);
});

test('nothing denied reaches the output, the search index included', () => {
  assert.deepEqual(out.leaks, []);
  assert.doesNotMatch(page('r/one'), /hush/i);
  assert.match(page('r/one'), /\(not public\)/);
  assert.doesNotMatch(page('r/one'), /github\.com\/me\/hush/);
});

test('the scan finds a planted word, also inside a gzipped file', async () => {
  const { gzipSync } = await import('node:zlib');
  writeFileSync(join(dist, 'planted.html'), 'see Hush_nvim');
  writeFileSync(join(dist, 'planted.pf_fragment'), gzipSync('hushnvim'));
  assert.deepEqual(scanOutput(dist, pattern).sort(), ['/planted.html', '/planted.pf_fragment']);
});

test('no script from a repository, no picture from another host', () => {
  const readme = page('r/one');
  assert.doesNotMatch(readme, /alert\(1\)|shields\.io/);
  assert.match(readme, /src="\/_img\/one\/docs\/shot\.png"/);
});

test('help tags are anchors and links', () => {
  assert.match(page('r/two/help/two'), /<b id="two-intro">/);
  assert.match(page('r/two/help/two'), /href="#two-intro"/);
});

test('no deny list, no build', () => {
  assert.throws(() => loadDeny({}, new URL('./no-such-file', import.meta.url)), /no deny list/);
  assert.equal(redact('the Hush.nvim way', pattern), 'the (not public) way');
});

test('a heading of a repository cannot take an id of the page frame', () => {
  const ids = [...page('r/one').matchAll(/ id="([^"]*)"/g)].map((m) => m[1]);
  assert.ok(ids.includes('search'));
  assert.equal(new Set(ids).size, ids.length);
});

test('a quoted help tag links to its anchor', () => {
  const help = page('r/two/help/two');
  assert.match(help, /<b id="&#39;quoted&#39;">/);
  assert.match(help, /href="#'quoted'">&#39;quoted&#39;<\/a>/);
});

test('every script the workflow calls is one pnpm runs', () => {
  const root = new URL('..', import.meta.url);
  const { scripts } = JSON.parse(readFileSync(new URL('package.json', root), 'utf8'));
  const workflow = readFileSync(new URL('.github/workflows/deploy.yml', root), 'utf8');
  const builtin = ['fetch', 'install', 'audit', 'publish', 'pack', 'deploy', 'prune'];
  for (const [, name] of workflow.matchAll(/run: pnpm ([\w:-]+)/g)) {
    if (name === 'install') continue;
    assert.ok(name in scripts && !builtin.includes(name), name);
  }
});
