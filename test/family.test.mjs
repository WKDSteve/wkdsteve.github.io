// The variants of one app as a family: read from the names of the allow list, shown on the start page of each
// repository as links with icons. Every repository here is invented, except the names of the allow list.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, before, test } from 'node:test';
import { build } from '../src/build.mjs';
import { families, familyNav, iconOf, variantOf } from '../src/family.mjs';

const allow = JSON.parse(readFileSync(new URL('../repos.allow.json', import.meta.url), 'utf8'));
const names = (family) => family?.members.map((m) => m.name);

test('a name says which variant of which app it is', () => {
  assert.deepEqual(variantOf('tasks-desktop'), { base: 'tasks', label: 'Desktop', rank: 0 });
  assert.deepEqual(variantOf('tasks.nvim'), { base: 'tasks', label: 'nvim', rank: 3 });
  assert.equal(variantOf('pult'), null);
  // an ending alone is no variant of anything
  assert.equal(variantOf('-web'), null);
  assert.equal(variantOf('.nvim'), null);
});

test('the families of the allow list: tasks, testing, rules, docmap', () => {
  const all = families(allow.repos.map((r) => r.name));
  assert.deepEqual(names(all.get('tasks.nvim')), [
    'tasks-desktop',
    'tasks-mobile',
    'tasks-web',
    'tasks.nvim',
  ]);
  assert.deepEqual(names(all.get('testing-web')), [
    'testing-desktop',
    'testing-web',
    'testing.nvim',
  ]);
  assert.deepEqual(names(all.get('rules-desktop')), ['rules-desktop', 'rules.nvim']);
  assert.deepEqual(names(all.get('docmap.nvim')), ['docmap-desktop', 'docmap.nvim']);
  assert.equal(all.get('tasks-desktop').base, 'tasks');
  // every member is a repository of the allow list, and each sees the same family
  const listed = new Set(allow.repos.map((r) => r.name));
  for (const [name, family] of all) {
    assert.ok(family.members.length > 1, name);
    assert.ok(
      family.members.some((m) => m.name === name),
      name,
    );
    for (const m of family.members) assert.ok(listed.has(m.name), m.name);
  }
});

test('a repository alone, or with a name like no variant, has no family', () => {
  const all = families(['solo.nvim', 'lib.nvim', 'hub-desktop', 'pult', 'web', 'a-web', 'a.nvim']);
  assert.deepEqual([...all.keys()].sort(), ['a-web', 'a.nvim']);
});

test('the icon is the 128 px file of the repository, a dot in the name written as a dash', () => {
  const files = new Set([
    'assets/icons/a-nvim/png/a-nvim-256.png',
    'assets/icons/a-nvim/png/a-nvim-128.png',
  ]);
  assert.equal(iconOf(files, 'a.nvim'), 'assets/icons/a-nvim/png/a-nvim-128.png');
  assert.equal(
    iconOf(new Set(['assets/icons/a-nvim/png/a-nvim-256.png']), 'a.nvim'),
    'assets/icons/a-nvim/png/a-nvim-256.png',
  );
  assert.equal(iconOf(new Set(['assets/icons/other/png/other-128.png']), 'a.nvim'), null);
});

test('the fan names its repositories, and a name cannot bring markup in', () => {
  const family = {
    base: 'a<b',
    members: [
      { name: 'a<b-web', label: 'Web' },
      { name: 'a<b.nvim', label: 'nvim' },
    ],
  };
  const html = familyNav('a<b-web', family, new Map());
  assert.doesNotMatch(html, /a<b/);
  assert.match(html, /aria-label="Variants of a&#60;b"/);
});

let work;
let dist;
let out;
const page = (url) => readFileSync(join(dist, url, 'index.html'), 'utf8');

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
  work = mkdtempSync(join(tmpdir(), 'docs-family-'));
  dist = join(work, 'dist');
  repo('app-desktop', {
    'README.md':
      '![app-desktop](assets/icons/app-desktop/png/app-desktop-128.png)\n\n# app-desktop\n\nText.\n',
    'docs/guide.md': '# Guide\n',
    'assets/icons/app-desktop/png/app-desktop-128.png': 'png',
  });
  repo('app.nvim', {
    // the icon is not the first thing here: it stays where the README has it
    'README.md': '# app.nvim\n\n![app-nvim](assets/icons/app-nvim/png/app-nvim-128.png)\n',
    'assets/icons/app-nvim/png/app-nvim-128.png': 'png',
  });
  // a variant without an icon
  repo('app-web', { 'README.md': '# app-web\n' });
  repo('solo.nvim', {
    'README.md': '![solo-nvim](assets/icons/solo-nvim/png/solo-nvim-128.png)\n\n# solo.nvim\n',
    'assets/icons/solo-nvim/png/solo-nvim-128.png': 'png',
  });
  out = await build({
    reposDir: join(work, 'repos'),
    dist,
    allow: {
      owner: 'me',
      groups: ['All'],
      repos: ['app-desktop', 'app.nvim', 'app-web', 'solo.nvim'].map((name) => ({
        name,
        group: 'All',
      })),
    },
    deny: ['hush.nvim'],
    baseline: [],
    search: false,
    log: () => {},
  });
});

after(() => rmSync(work, { recursive: true, force: true }));

const fanOf = (html) => html.match(/<nav class="family"[\s\S]*?<\/nav>/)?.[0];

test('the start page of a repository shows the other variants as links, named by their repository', () => {
  const fan = fanOf(page('r/app-desktop'));
  assert.ok(fan);
  assert.match(fan, /aria-label="Variants of app"/);
  const links = [...fan.matchAll(/<a href="([^"]*)" aria-label="([^"]*)">/g)].map((m) => [
    m[1],
    m[2],
  ]);
  assert.deepEqual(links, [
    ['/r/app-web/', 'app-web'],
    ['/r/app.nvim/', 'app.nvim'],
  ]);
  // no link to itself, its own icon named, the labels of the variants readable
  assert.match(
    fan,
    /<img src="\/_img\/app-desktop\/assets\/icons\/app-desktop\/png\/app-desktop-128\.png" alt="app-desktop" width="128" height="128"/,
  );
  assert.match(fan, /<span>Web<\/span>/);
  assert.match(fan, /<span>nvim<\/span>/);
  assert.match(fan, /\+2</);
  assert.deepEqual(out.fresh, []);
});

test('the icon the README opens with is shown once: the fan takes its place', () => {
  // in the page itself: the head names the icon too, for the preview of a shared link
  const shown = (url) => page(url).split('<body')[1];
  const html = shown('r/app-desktop');
  assert.equal(html.match(/app-desktop-128\.png/g).length, 1);
  assert.ok(html.indexOf('<nav class="family"') < html.indexOf('<h1'));
  // a README that has its icon further down keeps it there
  assert.equal(shown('r/app.nvim').match(/app-nvim-128\.png/g).length, 2);
});

test('every picture of a fan has a size and is in the build; a variant without an icon shows its letter', () => {
  const fan = fanOf(page('r/app.nvim'));
  for (const [img] of fan.matchAll(/<img [^>]*>/g)) assert.match(img, / width="\d+" height="\d+"/);
  assert.match(
    fan,
    /<a href="\/r\/app-web\/" aria-label="app-web"><span class="family-tile" aria-hidden="true">A<\/span><span>Web<\/span>/,
  );
  assert.match(
    fanOf(page('r/app-web')),
    /<span class="family-tile" role="img" aria-label="app-web">A<\/span>/,
  );
  for (const name of ['app-desktop', 'app.nvim']) {
    const slug = name.replace('.', '-');
    assert.ok(
      existsSync(join(dist, '_img', name, 'assets/icons', slug, 'png', `${slug}-128.png`)),
      name,
    );
  }
});

test('no fan on the other pages of a repository, and none for a repository alone', () => {
  assert.equal(fanOf(page('r/app-desktop/docs/guide')), undefined);
  assert.equal(fanOf(page('r/solo.nvim')), undefined);
  assert.match(page('r/solo.nvim'), /solo-nvim-128\.png/);
});

test('the fan needs no script and no style of its own in the page, and the viewer leaves it alone', () => {
  const fan = fanOf(page('r/app-desktop'));
  assert.doesNotMatch(fan, / style=|<script| on\w+=/);
  const sheet = readFileSync(new URL('../src/assets/site.css', import.meta.url), 'utf8');
  const css = sheet.slice(
    sheet.indexOf('/* the variants of one app'),
    sheet.indexOf('@media print'),
  );
  assert.ok(css.length > 500);
  // closed only where a pointer can hover, and then also open for the keyboard
  const hover = css.slice(css.indexOf('@media (hover: hover) {'));
  assert.match(hover, /\.family li \{\s*opacity: 0;/);
  assert.match(hover, /\.family:focus-within li/);
  assert.equal(css.slice(0, css.indexOf('@media (hover: hover) {')).includes('opacity: 0'), false);
  // movement only for those who have not asked for less
  assert.match(
    css,
    /@media \(hover: hover\) and \(prefers-reduced-motion: no-preference\) \{\s*\.family li \{\s*transition:/,
  );
  assert.equal((css.match(/\.family[^{]*\{[^}]*transition/g) ?? []).length, 2);
  const viewer = readFileSync(new URL('../src/assets/viewer.js', import.meta.url), 'utf8');
  assert.match(viewer, /closest\('a, \.family'\)/);
});

test('a tile of the overview: the icon beside the name, the main pages as links, the other variants in the corner', () => {
  const start = page('');
  const tile = (name) =>
    start.match(
      new RegExp(
        `<li[^>]*><div class="card-head">(?:(?!<li[ >]|</ul><h2)[\\s\\S])*?href="/r/${name.replace('.', '\\.')}/">[\\s\\S]*?</p>(?:<nav[\\s\\S]*?</nav>)?</li>`,
      ),
    )?.[0];
  const desktop = tile('app-desktop');
  assert.ok(desktop);
  // its own icon once, sized, beside the link that is the tile
  assert.match(
    desktop,
    /^<li class="with-family"><div class="card-head"><img src="\/_img\/app-desktop\/[^"]*app-desktop-128\.png" alt="" width="28" height="28" loading="lazy" decoding="async"><a href="\/r\/app-desktop\/">app-desktop<\/a><\/div>/,
  );
  assert.equal(desktop.match(/app-desktop-128\.png/g).length, 1);
  // a main page of the repository as a link of its own, the start page not among them
  assert.match(
    desktop,
    /<p class="jump"><a href="\/r\/app-desktop\/docs\/guide\/">Guide<\/a><\/p>/,
  );
  // the other variants, named by their repository
  const links = [...desktop.matchAll(/<a href="([^"]*)" aria-label="([^"]*)" title="\2">/g)].map(
    (m) => m[1],
  );
  assert.deepEqual(links, ['/r/app-web/', '/r/app.nvim/']);
  assert.doesNotMatch(desktop, /family-own/);
  for (const [img] of desktop.matchAll(/<img [^>]*>/g))
    assert.match(img, / alt="" width="28" height="28" loading="lazy"/);
  // a repository alone: its icon, no corner; one without an icon file: its letter; one without other pages: no links
  const solo = tile('solo.nvim');
  assert.match(solo, /^<li><div class="card-head"><img [^>]*solo-nvim-128\.png/);
  assert.doesNotMatch(solo, /family-card|class="jump"/);
  assert.match(
    tile('app-web'),
    /<div class="card-head"><span class="family-tile" aria-hidden="true">A<\/span><a href="\/r\/app-web\/">/,
  );
  assert.equal(start.match(/class="family family-card"/g).length, 3);
  assert.equal(start.match(/class="card-head"/g).length, 4);
  assert.ok(existsSync(join(dist, '_img/solo.nvim/assets/icons/solo-nvim/png/solo-nvim-128.png')));
});

test('the links inside a tile are not the tile: no cover of their own, and they lie above the cover of the tile', () => {
  const sheet = readFileSync(new URL('../src/assets/site.css', import.meta.url), 'utf8');
  assert.match(sheet, /\.cards \.jump a::after,\s*\.family-card a::after \{\s*content: none;/);
  assert.match(sheet, /\.cards \.jump \{\s*position: relative;\s*z-index: 1;/);
  assert.match(sheet, /\.family-card ul \{\s*position: relative;\s*z-index: 1;/);
  // an entry of the corner is a list item inside a tile: it must not look like a tile itself
  assert.match(sheet, /\.family-card li \{[^}]*border: 0;[^}]*background: none;/);
  // the variants on a tile are never hidden, only held back where a pointer can hover, and can always be clicked
  const corner = sheet.slice(
    sheet.indexOf('/* the other variants of the app on its tile'),
    sheet.indexOf('@media print'),
  );
  assert.match(
    corner,
    /@media \(hover: hover\) \{\s*\.family-card ul \{\s*pointer-events: auto;\s*\}\s*\.family-card li \{\s*opacity: 0\.7;\s*transform: none;/,
  );
  assert.match(corner, /\.cards li:focus-within \.family-card li \{\s*opacity: 1;/);
});
