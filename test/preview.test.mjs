// What a search engine and the preview of a shared link read in the head of a page. Every repository here is invented.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, before, test } from 'node:test';
import { build } from '../src/build.mjs';
import { changedFiles, parseChanged } from '../src/collect.mjs';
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
    // the fixtures have no commit: what the history of a clone says is given here
    changedOf: (dir) =>
      dir.endsWith('shown.nvim') ? new Map([['README.md', '2026-11-03']]) : changedFiles(dir),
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
  assert.doesNotMatch(html, /name="description"|og:description|og:image|rel="canonical"/);
  const both = layout({
    title: 't',
    body: '',
    description: 'two\nlines "quoted"',
    image: 'https://x.test/a"b.png',
  });
  assert.equal(meta(both, 'description'), 'two lines &quot;quoted&quot;');
  assert.equal(meta(both, 'og:image'), 'https://x.test/a&#34;b.png');
});

test('the sitemap lists every page once by its full address, and robots.txt says where it is', () => {
  const map = readFileSync(join(dist, 'sitemap.xml'), 'utf8');
  const urls = [...map.matchAll(/<url><loc>([^<]*)<\/loc>/g)].map((m) => m[1]);
  assert.deepEqual(urls, [...new Set(urls)].sort());
  for (const url of [
    '/',
    '/a-z/',
    '/about/',
    '/map/',
    '/r/plain/',
    '/r/shown.nvim/',
    '/r/shown.nvim/docs/usage/',
  ])
    assert.ok(urls.includes(`https://me.github.io${url}`), url);
  // every address is a page of the build, and the page for a missing address is none of them
  for (const url of urls) {
    assert.match(url, /^https:\/\/me\.github\.io\/[^?#]*\/$|^https:\/\/me\.github\.io\/$/, url);
    readFileSync(join(dist, decodeURIComponent(new URL(url).pathname), 'index.html'));
  }
  assert.doesNotMatch(map, /404/);
  // the day a page was last changed, where the history says it, and nothing where it does not
  assert.ok(
    map.includes(
      '<url><loc>https://me.github.io/r/shown.nvim/</loc><lastmod>2026-11-03</lastmod></url>',
    ),
  );
  assert.equal(map.match(/<lastmod>/g).length, 1);
  assert.match(
    map,
    /^<\?xml version="1\.0" encoding="UTF-8"\?>\n<urlset xmlns="http:\/\/www\.sitemaps\.org\/schemas\/sitemap\/0\.9">\n/,
  );
  assert.equal(
    readFileSync(join(dist, 'robots.txt'), 'utf8'),
    'User-agent: *\nAllow: /\n\nSitemap: https://me.github.io/sitemap.xml\n',
  );
});

test('every page with an address of its own names it as canonical; the page for a missing address does not', () => {
  const canonical = (html) => html.match(/<link rel="canonical" href="([^"]*)">/)?.[1];
  assert.equal(canonical(head('r/shown.nvim')), 'https://me.github.io/r/shown.nvim/');
  assert.equal(
    canonical(head('r/shown.nvim/docs/usage')),
    'https://me.github.io/r/shown.nvim/docs/usage/',
  );
  assert.equal(canonical(head('')), 'https://me.github.io/');
  assert.equal(canonical(head('a-z')), 'https://me.github.io/a-z/');
  assert.equal(canonical(readFileSync(join(dist, '404.html'), 'utf8')), undefined);
});

test('a page says when it was last changed, where the history of its repository says it', () => {
  const body = (url) => readFileSync(join(dist, url, 'index.html'), 'utf8').split('<body')[1];
  assert.match(
    body('r/shown.nvim'),
    /<dt>Changed<\/dt><dd><time datetime="2026-11-03">2026-11-03<\/time><\/dd>/,
  );
  assert.doesNotMatch(body('r/shown.nvim/docs/usage'), /<dt>Changed<\/dt>/);
  assert.doesNotMatch(body('r/plain'), /<dt>Changed<\/dt>/);
});

test('the day of a file is that of its newest commit; a clone without history says nothing', () => {
  const log =
    '\x002026-12-02\n\nREADME.md\ndocs/a b.md\n\x002026-12-01\n\x002026-11-20\n\nREADME.md\ndocs/old.md\n';
  assert.deepEqual(
    [...parseChanged(log)],
    [
      ['README.md', '2026-12-02'],
      ['docs/a b.md', '2026-12-02'],
      ['docs/old.md', '2026-11-20'],
    ],
  );
  assert.equal(parseChanged('').size, 0);
  assert.equal(parseChanged('\x00not a day\n\nREADME.md\n').size, 0);
  // a repository without a commit, and a folder that is no repository
  assert.equal(changedFiles(join(work, 'repos', 'plain')).size, 0);
  assert.equal(changedFiles(join(work, 'nowhere')).size, 0);
});
