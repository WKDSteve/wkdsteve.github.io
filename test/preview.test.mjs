// What a search engine and the preview of a shared link read in the head of a page. Every repository here is invented.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, before, test } from 'node:test';
import { build } from '../src/build.mjs';
import { layout } from '../src/layout.mjs';

let work;
let dist;
const head = (url) => readFileSync(join(dist, url, 'index.html'), 'utf8').split('<body')[0];
const meta = (html, key) =>
  html.match(new RegExp(`<meta (?:name|property)="${key}" content="([^"]*)">`))?.[1];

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
  work = mkdtempSync(join(tmpdir(), 'docs-preview-'));
  dist = join(work, 'dist');
  repo('shown.nvim', {
    'README.md':
      '# shown.nvim\n\nIt says "hello" to <b>everyone</b> & pairs with hush.nvim,\nover two lines of its README.\n',
    'docs/usage.md': '# Usage\n\n| a | b |\n| - | - |\n| 1 | 2 |\n',
    'assets/icons/shown-nvim/png/shown-nvim-128.png': 'png',
  });
  repo('plain', {
    'README.md': '# plain\n\nA repository without an icon of its own, said in a sentence.\n',
  });
  await build({
    reposDir: join(work, 'repos'),
    dist,
    allow: {
      owner: 'Me',
      groups: ['All'],
      repos: ['shown.nvim', 'plain'].map((name) => ({ name, group: 'All' })),
    },
    deny: ['hush.nvim'],
    baseline: [],
    search: false,
    log: () => {},
  });
});

after(() => rmSync(work, { recursive: true, force: true }));

test('a page of a repository is described by its first sentence, and shows the icon of the repository', () => {
  const start = head('r/shown.nvim');
  const said = meta(start, 'description');
  // one line, no markup, no quote that would end the attribute, and never a word that is not public
  assert.equal(
    said,
    'It says &quot;hello&quot; to everyone &amp; pairs with (not public), over two lines of its README.',
  );
  assert.equal(meta(start, 'og:description'), said);
  assert.equal(meta(start, 'og:title'), 'Overview · shown.nvim');
  assert.equal(meta(start, 'og:site_name'), 'wkd docs');
  assert.equal(meta(start, 'og:type'), 'website');
  assert.equal(meta(start, 'twitter:card'), 'summary');
  // a full address: a preview is fetched from elsewhere
  assert.equal(
    meta(start, 'og:image'),
    'https://me.github.io/_img/shown.nvim/assets/icons/shown-nvim/png/shown-nvim-128.png',
  );
});

test('a page without a sentence says what it is a page of; a repository without an icon shows that of the site', () => {
  assert.equal(
    meta(head('r/shown.nvim/docs/usage'), 'description'),
    'Usage, a page of the documentation of shown.nvim.',
  );
  assert.equal(
    meta(head('r/plain'), 'og:image'),
    'https://me.github.io/_assets/icons/apple-touch-icon.png',
  );
  assert.match(meta(head('r/plain'), 'description'), /^A repository without an icon/);
});

test('the overviews describe the site', () => {
  for (const url of ['', 'a-z', 'about']) {
    const html = head(url);
    assert.match(meta(html, 'description'), /^The documentation of 2 repositories: /, url);
    assert.equal(meta(html, 'og:image'), 'https://me.github.io/_assets/icons/apple-touch-icon.png');
  }
  assert.equal(meta(head(''), 'og:title'), 'wkd docs');
});

test('the head takes no markup from a title, and leaves out what it was not given', () => {
  const html = layout({ title: 'a "b" <c>', body: '' });
  assert.equal(meta(html, 'og:title'), 'a &#34;b&#34; &#60;c&#62;');
  assert.doesNotMatch(html, /name="description"|og:description|og:image/);
  const both = layout({
    title: 't',
    body: '',
    description: 'two\nlines "quoted"',
    image: 'https://x.test/a"b.png',
  });
  assert.equal(meta(both, 'description'), 'two lines &quot;quoted&quot;');
  assert.equal(meta(both, 'og:image'), 'https://x.test/a&#34;b.png');
});
