// Builds dist/ from the clones in .repos/. Fails on a new dead link and on any denied word in the output.
// Environment: DOCS_REPOS (folder with the clones), DOCS_DENY, DOCS_ONLY (comma list), DOCS_DIST.
import {
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { changedFiles, collectRepo } from './collect.mjs';
import { denyPattern, hasDenied, loadDeny, redact } from './deny.mjs';
import { diagramFigure } from './diagrams.mjs';
import { families, familyNav, iconOf, picture } from './family.mjs';
import { ICONS, layout, PLACES, SITE_NAME, WORKSHOP } from './layout.mjs';
import { esc, helpHeadings, helpTags, renderHelp, renderMarkdown } from './render.mjs';
import { glossary, isWorkflow, REFERENCE, reference, workflows } from './scenes.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const TITLES = { 'README.md': 'Overview' };

export async function build({
  reposDir = process.env.DOCS_REPOS ?? join(root, '.repos'),
  dist = process.env.DOCS_DIST ?? join(root, 'dist'),
  allow = JSON.parse(readFileSync(join(root, 'repos.allow.json'), 'utf8')),
  deny = loadDeny(),
  baseline = readJson(join(root, 'dead-links.baseline.json'), []),
  only = process.env.DOCS_ONLY?.split(',').filter(Boolean),
  search = true,
  built = new Date().toISOString().slice(0, 10),
  changedOf = changedFiles,
  log = console.log,
} = {}) {
  const pattern = denyPattern(deny);
  const chosen = allow.repos.filter((r) => !only?.length || only.includes(r.name));
  for (const r of chosen)
    if (hasDenied(r.name, pattern)) throw new Error(`repos.allow.json holds a denied name`);
  const missing = chosen.filter((r) => !existsSync(join(reposDir, r.name, '.git')));
  if (missing.length) throw new Error(`not fetched: ${missing.map((r) => r.name).join(', ')}`);

  const repos = chosen.map((r) => ({ ...collectRepo(reposDir, r.name, pattern), group: r.group }));
  const site = { owner: allow.owner, repos: new Map(repos.map((r) => [r.name.toLowerCase(), r])) };
  rmSync(dist, { recursive: true, force: true });

  // first pass: render every page, collect links, pictures, anchors
  const warnings = [];
  const ctx = {
    dead: [],
    images: new Map(),
    files: new Map(),
    warn: (message) => warnings.push(redact(message, pattern)),
  };
  const pages = new Map();
  for (const repo of repos) {
    const tags = new Map();
    const changed = changedOf(repo.dir);
    const sources = new Map();
    for (const [path, url] of repo.pages) {
      sources.set(path, readFileSync(join(repo.dir, path), 'utf8'));
      if (path.endsWith('.txt')) for (const tag of helpTags(sources.get(path))) tags.set(tag, url);
    }
    for (const [path, url] of repo.pages) {
      const links = [];
      const source = sources.get(path);
      const help = path.endsWith('.txt');
      const diagram = /\.mmd$/i.test(path);
      const where = (message) => ctx.warn(`${repo.name}/${path}: ${message}`);
      const { html, headings } = help
        ? { html: renderHelp(source, url, tags), headings: helpHeadings(source) }
        : diagram
          ? { html: diagramFigure(source, 'dg-1', where), headings: [] }
          : renderMarkdown(source, repo, path, site, { ...ctx, links, warn: where });
      const h1 = headings.find((h) => h.level === 1)?.text;
      const file = path
        .split('/')
        .pop()
        .replace(/\.(md|mmd|txt)$/i, '');
      const title = diagram
        ? `Diagram: ${redact(file, pattern)}`
        : help
          ? `:help ${file}`
          : redact(
              TITLES[path] ?? (h1 || (/^readme$/i.test(file) ? path.split('/').at(-2) : file)),
              pattern,
            );
      const anchors = new Set([...html.matchAll(/ (?:id|name)="([^"]*)"/g)].map((m) => m[1]));
      pages.set(url, {
        repo,
        path,
        url,
        title,
        html: redact(html, pattern),
        headings: headings.map((h) => ({
          ...h,
          text: redact(h.text, pattern),
          id: redact(h.id, pattern),
        })),
        links,
        anchors,
        help,
        changed: changed.get(path) ?? '',
      });
    }
  }

  // second pass: anchors and backlinks
  const back = new Map();
  for (const page of pages.values()) {
    for (const { page: target, anchor } of page.links) {
      const to = pages.get(target);
      if (!to) continue;
      let id = anchor;
      try {
        id = decodeURIComponent(anchor);
      } catch {}
      if (id && !to.help && !to.anchors.has(id) && !to.anchors.has(id.toLowerCase()))
        ctx.dead.push({
          from: `${page.repo.name}/${page.path}`,
          to: `${to.repo.name}/${to.path}#${id}`,
        });
      if (to === page) continue;
      if (!back.has(target)) back.set(target, new Set());
      back.get(target).add(page.url);
    }
  }

  // every page with an address of its own, for the sitemap (not the page for an address that does not exist)
  const written = [];
  const write = (url, framed) => {
    const own = !url.endsWith('.html');
    if (own) written.push(url);
    const html = framed(own ? origin + url : '');
    const file = join(dist, decodeURIComponent(url), url.endsWith('.html') ? '' : 'index.html');
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, html);
  };

  // what the repositories write in the same form everywhere, gathered once
  const all = [...pages.values()];
  const scenes = {
    workflows: workflows(all, allow.groups),
    glossary: glossary(all),
    ...reference(all),
  };
  const has = {
    workflows: scenes.workflows.count > 0,
    keys: REFERENCE.some((kind) => scenes[kind.id].count > 0),
    glossary: scenes.glossary.count > 0,
  };
  const places = PLACES.filter((p) => has[p.id] ?? true);
  const st = (html) => `<span class="st">${html}</span>`;
  const count = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
  const siteStatus = `${st(`${repos.length} repositories`)}${st(`${pages.size} pages`)}${st(`Built ${built}`)}`;
  // what a shared link shows where a page says nothing of its own: the site in a sentence, and its icon
  const origin = `https://${allow.owner.toLowerCase()}.github.io`;
  const siteAbout = `The documentation of ${count(repos.length, 'repository', 'repositories')}: READMEs, guides, keys, workflows and help, rebuilt from the sources every night.`;
  // a page is framed before it has its address: write() gives it, and with it the canonical link
  const frame = (options) => (canonical) =>
    layout({
      areas: allow.groups,
      places,
      status: siteStatus,
      description: siteAbout,
      image: `${origin}/_assets/icons/apple-touch-icon.png`,
      canonical,
      ...options,
    });

  // the variants of one app, among the repositories of this build, and the icon of every repository
  const fans = families(repos.map((r) => r.name));
  const icons = new Map();
  for (const repo of repos) {
    const path = iconOf(repo.files, repo.name);
    if (!path || hasDenied(path, pattern)) continue;
    const url = `/_img/${repo.name}/${path}`;
    icons.set(repo.name, url);
    ctx.images.set(url, { repo, path });
  }
  // a README that opens with the icon of its repository: the fan takes its place
  const fan = (repo, html) => {
    const nav = familyNav(repo.name, fans.get(repo.name), icons);
    const own = icons.get(repo.name);
    const lead = own && html.match(/^\s*<p><img src="([^"]*)"[^>]*><\/p>\s*/);
    return { nav, html: lead && lead[1] === own ? html.slice(lead[0].length) : html };
  };

  for (const page of pages.values()) {
    const { repo } = page;
    const from = [...(back.get(page.url) ?? [])].map((u) => pages.get(u));
    const to = [...new Set(page.links.map((l) => l.page))]
      .filter((u) => u !== page.url && pages.has(u))
      .map((u) => pages.get(u));
    const entry = (p) =>
      `<li><a href="${p.url}">${esc(p.title)}<span class="from">${esc(p.repo.name)}</span></a></li>`;
    const section = (name, list) =>
      list.length
        ? `<details${list.length > 12 ? '' : ' open'}><summary>${name} (${list.length})</summary><ul>${list.map(entry).join('')}</ul></details>`
        : '';
    const source = `https://github.com/${allow.owner}/${repo.name}/blob/main/${encodeURI(page.path)}`;
    const heading = /<h1[ >]/.test(page.html) ? '' : `<h1>${esc(page.title)}</h1>`;
    const map = repo.files.has('docs/map/index.html')
      ? `https://${allow.owner.toLowerCase()}.github.io/${repo.name}/`
      : '';
    const toc = page.headings.filter((h) => h.level === 2 || h.level === 3);
    const outline =
      toc.length > 1
        ? `<details open><summary>On this page</summary><ul class="toc">${toc
            .map(
              (h) =>
                `<li class="lvl-${h.level}"><a href="#${encodeURIComponent(h.id)}">${esc(h.text)}</a></li>`,
            )
            .join('')}</ul></details>`
        : '';
    const pictures = (page.html.match(/<img /g) ?? []).length;
    const about = `<details open><summary>Repository</summary><dl><dt>Name</dt><dd><a href="/r/${repo.name}/">${esc(repo.name)}</a></dd><dt>Area</dt><dd>${esc(repo.group)}</dd><dt>Pages</dt><dd>${repo.pages.size}</dd>${page.changed ? `<dt>Changed</dt><dd><time datetime="${page.changed}">${page.changed}</time></dd>` : ''}${pictures ? `<dt>Pictures</dt><dd>${pictures} on this page</dd>` : ''}</dl></details>`;
    const workflow = isWorkflow(page);
    const start = page.url === `/r/${repo.name}/`;
    const top = start && fans.has(repo.name) ? fan(repo, page.html) : { nav: '', html: page.html };
    const over = start ? glance(repo, page, pages) : '';
    write(
      page.url,
      frame({
        title: `${page.title} · ${repo.name}`,
        // the first sentence of the page; one without (the Vim help, a table) says what it is a page of
        description:
          leadOf(page.html) ||
          `${esc(page.title)}, a page of the documentation of ${esc(repo.name)}.`,
        ...(icons.has(repo.name) ? { image: `${origin}${icons.get(repo.name)}` } : {}),
        place: 'repos',
        side: repoSide(repo, pages, page.url),
        insp: {
          label: 'About this page',
          head: 'This page',
          short: 'Outline',
          html: `${outline}${section('Refers to', to)}${section('What links here', from)}${about}`,
        },
        tabs: repoTabs(repo, pages, page.url),
        tabsLabel: `Main pages of ${repo.name}`,
        actions: `${map ? `<a class="btn" href="${map}">${ICONS.map}<span>Module map</span></a>` : ''}<a class="btn" href="${source}" rel="noreferrer">${ICONS.out}<span>Source</span></a>`,
        status: `<a class="st" href="/r/${repo.name}/">${esc(repo.name)}</a>${st(esc(repo.group))}${st(`<code>${esc(redact(page.path, pattern))}</code>`)}${st(`Built ${built}`)}`,
        body: `<span hidden data-pagefind-meta="title">${esc(`${repo.name} › ${page.title}`)}</span>${top.nav}${heading}${over}${top.html}`,
        cls: page.help ? 'doc doc-help' : workflow ? 'doc scene-workflow' : 'doc',
        index: true,
        group: repo.group,
        kind: kindOf(page),
        repo: repo.name,
      }),
    );
  }

  // a repository without a README still has an address
  for (const repo of repos) {
    const url = `/r/${repo.name}/`;
    if (!pages.has(url))
      write(
        url,
        frame({
          title: repo.name,
          place: 'repos',
          side: repoSide(repo, pages, url),
          tabs: repoTabs(repo, pages, url),
          body: `<h1>${esc(repo.name)}</h1><p>This repository has no README. Its pages are in the list.</p>`,
        }),
      );
  }

  writeOverviews({ repos, pages, allow, write, frame, scenes, has, places, count, fans, icons });
  // for search engines: every page by its full address, and where that list is
  writeFileSync(
    join(dist, 'sitemap.xml'),
    `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${[
      ...new Set(written),
    ]
      .sort()
      .map(
        (url) =>
          `<url><loc>${esc(origin + url)}</loc>${pages.get(url)?.changed ? `<lastmod>${pages.get(url).changed}</lastmod>` : ''}</url>\n`,
      )
      .join('')}</urlset>\n`,
  );
  writeFileSync(
    join(dist, 'robots.txt'),
    `User-agent: *\nAllow: /\n\nSitemap: ${origin}/sitemap.xml\n`,
  );

  for (const [url, { repo, path }] of ctx.images) {
    if (hasDenied(path, pattern)) continue;
    const to = join(dist, url);
    mkdirSync(dirname(to), { recursive: true });
    cpSync(join(repo.dir, path), to);
  }
  for (const [url, { repo, path }] of ctx.files) {
    if (hasDenied(path, pattern)) continue;
    const to = join(dist, url);
    mkdirSync(dirname(to), { recursive: true });
    cpSync(join(repo.dir, path), to);
  }
  cpSync(join(root, 'src', 'assets'), join(dist, '_assets'), { recursive: true });
  // the comments of the stylesheet are for its source, not for a visitor
  const sheet = join(dist, '_assets', 'site.css');
  writeFileSync(sheet, readFileSync(sheet, 'utf8').replace(/\/\*[\s\S]*?\*\/\n*/g, ''));
  cpSync(join(root, 'src', 'static'), dist, { recursive: true });
  writeFileSync(join(dist, '.nojekyll'), '');

  if (search) await index(dist);

  const key = (d) => `${d.from} -> ${d.to}`;
  const dead = [...new Set(ctx.dead.map((d) => redact(key(d), pattern)))].sort();
  const known = new Set(baseline);
  const fresh = dead.filter((d) => !known.has(d));
  const leaks = scanOutput(dist, pattern);
  for (const warning of warnings) log(`build: warning: ${warning}`);
  log(`build: ${repos.length} repositories, ${pages.size} pages, ${ctx.images.size} pictures`);
  log(
    `build: ${dead.length} dead links (${fresh.length} new), ${leaks.length} files with a denied word`,
  );
  return { pages, dead, fresh, leaks, back, warnings };
}

function kindOf(page) {
  if (page.help) return 'help';
  if (/(^|\/)glossary\.md$/i.test(page.path)) return 'glossary';
  if (isWorkflow(page)) return 'workflow';
  return /(^|\/)readme\.md$/i.test(page.path) ? 'readme' : 'docs';
}

// The files most repositories name the same way: they are the tabs of a repository.
const MAIN = [
  ['Overview', /^readme\.md$/i],
  ['What you get', /^docs\/what-you-get\.md$/i],
  ['Quickstart', /^docs\/quick-?start\.md$/i],
  ['Install', /^docs\/install(ation)?\.md$/i],
  ['Usage', /^docs\/usage\.md$/i],
  ['Features', /^docs\/features\.md$/i],
  ['Views', /^docs\/views\.md$/i],
  ['Configuration', /^docs\/config(uration)?\.md$/i],
  ['Commands', /^docs\/commands\.md$/i],
  ['Keys', /^docs\/(bindings|keymaps|keys)\.md$/i],
  ['Workflow', /^docs\/workflows?\.md$/i],
  ['API', /^docs\/api\.md$/i],
  ['Health', /^docs\/health\.md$/i],
  ['Glossary', /^docs\/glossary\.md$/i],
  ['Help', /^doc\/[^/]+\.txt$/],
];

/** The first paragraph of rendered Markdown that says something, as text of at most 160 characters. */
export function leadOf(html = '') {
  // status banners are quoted blocks: not what the page is about
  const body = html.replace(/<blockquote[\s\S]*?<\/blockquote>/g, '');
  const text = [...body.matchAll(/<p>([\s\S]*?)<\/p>/g)]
    .map((m) => m[1].replace(/<[^>]*>/g, '').trim())
    .find((t) => t.length > 30);
  if (!text) return '';
  return text.length > 160 ? `${text.slice(0, 157).replace(/\s+\S*$|&[^;]*$/, '')}…` : text;
}

/**
 * The main pages of a repository at a glance, for the top of its start page: the pages its tabs lead to, each
 * as a tile with its first sentence (a page without one, like the Vim help, says how many sections it has).
 * Fewer than two tiles are no overview: then there is none.
 */
export function glance(repo, readme, pages) {
  const tiles = repoTabs(repo, pages, '')
    .filter((tab) => tab.href !== readme.url)
    .map((tab) => {
      const page = pages.get(tab.href);
      const sections = page.headings.filter((h) => h.level === 2).length;
      const text = leadOf(page.html) || (sections > 1 ? `${sections} sections` : '');
      return `<li><a href="${tab.href}">${esc(tab.label)}</a>${text ? `<p>${text}</p>` : ''}</li>`;
    });
  if (tiles.length < 2) return '';
  return `<nav class="glance" aria-label="Main pages of ${esc(repo.name)}" data-pagefind-ignore><ul class="cards">${tiles.join('')}</ul></nav>`;
}

function repoTabs(repo, pages, current) {
  const tabs = [];
  for (const [label, pattern] of MAIN) {
    const path = [...repo.pages.keys()].sort().find((p) => pattern.test(p));
    if (!path || !pages.has(repo.pages.get(path))) continue;
    const href = repo.pages.get(path);
    tabs.push({ href, label, current: href === current });
  }
  // a repository that names its files its own way (the apps) would show one tab: the files directly in docs/
  // fill the row, under their own names
  const taken = new Set(tabs.map((tab) => tab.href));
  for (const path of [...repo.pages.keys()].sort()) {
    if (tabs.length >= TABS_FILLED) break;
    const href = repo.pages.get(path);
    const name = /^docs\/([^/]+)\.md$/i.exec(path)?.[1];
    if (!name || taken.has(href) || !pages.has(href)) continue;
    tabs.push({ href, label: tabLabel(name), current: href === current });
  }
  return tabs;
}

/** Up to this many tabs a row is filled with the other files of docs/. */
const TABS_FILLED = 7;
const SHORT = /^(ai|api|ci|cli|gpu|ui|faq|lsp)$/i;

/** PROCESSES → Processes, AI-PROTOCOL → AI protocol, quick_start → Quick start. */
export function tabLabel(name) {
  const words = name
    .split(/[-_]+/)
    .filter(Boolean)
    .map((word) => (SHORT.test(word) ? word.toUpperCase() : word.toLowerCase()));
  const text = words.join(' ');
  return text.charAt(0).toUpperCase() + text.slice(1);
}

const FOLDERS = { '': 'Repository', docs: 'Documentation', doc: 'Vim help' };

/** The pages of a repository, one section a folder. */
function repoSide(repo, pages, current) {
  const groups = new Map();
  for (const [path, url] of repo.pages) {
    const folder = path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '';
    if (!groups.has(folder)) groups.set(folder, []);
    groups.get(folder).push(pages.get(url) ?? { url, title: path });
  }
  const html = [...groups.keys()]
    .sort()
    .map((folder) => {
      const list = groups.get(folder).sort((a, b) => a.title.localeCompare(b.title, 'en'));
      const open = list.some((p) => p.url === current) || folder === '' || groups.size < 4;
      const items = list
        .map(
          (p) =>
            `<li><a href="${p.url}"${p.url === current ? ' aria-current="page"' : ''}>${esc(p.title)}</a></li>`,
        )
        .join('');
      return `<details${open ? ' open' : ''}><summary>${esc(FOLDERS[folder] ?? folder)} <span class="n">${list.length}</span></summary><ul>${items}</ul></details>`;
    })
    .join('');
  return { label: `Pages of ${repo.name}`, head: repo.name, short: 'Pages', html };
}

function writeOverviews({
  repos,
  pages,
  allow,
  write,
  frame,
  scenes,
  has,
  places,
  count,
  fans,
  icons,
}) {
  const summary = (repo) => leadOf(pages.get(`/r/${repo.name}/`)?.html);
  // the main pages of a repository, as its page shows them as tabs: up to three, the start page left out
  const jump = (repo) => {
    const links = repoTabs(repo, pages, '')
      .filter((tab) => tab.href !== `/r/${repo.name}/`)
      .slice(0, 3)
      .map((tab) => `<a href="${tab.href}">${esc(tab.label)}</a>`);
    return links.length ? `<p class="jump">${links.join('')}</p>` : '';
  };
  const groups = allow.groups.filter((g) => repos.some((r) => r.group === g));
  const sections = groups
    .map((group, i) => {
      const list = repos.filter((r) => r.group === group);
      return `<h2 class="group" id="g-${i}">${esc(group)} <span class="n">${list.length}</span></h2><ul class="cards">${list
        .map(
          (r) =>
            `<li${fans.has(r.name) ? ' class="with-family"' : ''}><div class="card-head">${picture(r.name, icons.get(r.name), 28, '', ' loading="lazy"')}<a href="/r/${r.name}/">${esc(r.name)}</a></div><p>${summary(r)}</p>${jump(r)}<p class="meta">${count(r.pages.size, 'page')}${[...r.pages.keys()].some((p) => p.endsWith('.txt')) ? ' · Vim help' : ''}</p>${fans.has(r.name) ? familyNav(r.name, fans.get(r.name), icons, { card: true }) : ''}</li>`,
        )
        .join('')}</ul>`;
    })
    .join('');
  const banner = `<a class="wkd" href="${WORKSHOP}"><strong>One <em>workshop.</em></strong><span>See the plugins and apps at work: pictures, demos, and a game to play.</span><span class="go">Visit wkd <i aria-hidden="true">→</i></span></a>`;
  const figures = [
    [repos.length, 'repositories', '#g-0'],
    [pages.size, 'pages', '/a-z/'],
    ...(has.workflows ? [[scenes.workflows.count, 'workflows', '/workflows/']] : []),
    ...(has.keys
      ? [
          [
            REFERENCE.reduce((n, kind) => n + scenes[kind.id].count, 0),
            'reference entries',
            '/keys/',
          ],
        ]
      : []),
    ...(has.glossary ? [[scenes.glossary.count, 'glossary terms', '/glossary/']] : []),
  ];
  write(
    '/',
    frame({
      title: SITE_NAME,
      place: 'repos',
      wide: true,
      tabs: groups.map((g, i) => ({ href: `#g-${i}`, label: g })),
      tabsLabel: 'Areas',
      body: `<h1>${SITE_NAME}</h1><p class="lead">The READMEs and documentation of ${repos.length} open repositories, linked with each other and searchable, built from their <code>main</code> branches.</p>
<ul class="figures">${figures.map(([n, label, href]) => `<li><a href="${href}"><b>${n}</b>${label}</a></li>`).join('')}</ul>${banner}${sections}`,
    }),
  );

  const sorted = [...pages.values()].sort((a, b) =>
    a.title.localeCompare(b.title, 'en', { sensitivity: 'base' }),
  );
  const letters = new Map();
  for (const p of sorted) {
    const first = p.title.replace(/^[^a-z0-9]+/i, '')[0]?.toUpperCase() ?? '#';
    const letter = /[A-Z]/.test(first) ? first : '#';
    if (!letters.has(letter)) letters.set(letter, []);
    letters.get(letter).push(p);
  }
  const keys = [...letters.keys()].sort();
  const id = (k) => `l-${k === '#' ? 'other' : k}`;
  write(
    '/a-z/',
    frame({
      title: 'All pages',
      place: 'pages',
      wide: true,
      tabs: keys.map((k) => ({ href: `#${id(k)}`, label: k })),
      tabsLabel: 'Letters',
      body: `<h1>All pages</h1><p class="lead">${pages.size} pages by title.</p>${keys
        .map(
          (k) =>
            `<h2 class="group" id="${id(k)}">${k} <span class="n">${letters.get(k).length}</span></h2><ul class="columns">${letters
              .get(k)
              .map(
                (p) =>
                  `<li><a href="${p.url}">${esc(p.title)}</a> <span class="meta">${esc(p.repo.name)}</span></li>`,
              )
              .join('')}</ul>`,
        )
        .join('')}`,
    }),
  );

  if (has.workflows)
    write(
      '/workflows/',
      frame({
        title: 'Workflows',
        place: 'workflows',
        wide: true,
        tabs: scenes.workflows.tabs,
        tabsLabel: 'Areas',
        body: `<h1>Workflows</h1><p class="lead">How each tool is meant to be used: ${count(scenes.workflows.count, 'workflow page')}, each with its sections as the steps of a path.</p>${scenes.workflows.body}`,
      }),
    );
  if (has.keys) {
    // the first kind keeps the address of the place, also when it is empty
    const shown = REFERENCE.filter((kind, i) => i === 0 || scenes[kind.id].count > 0);
    for (const kind of shown)
      write(
        kind.url,
        frame({
          title: kind.label,
          place: 'keys',
          wide: true,
          tabs: shown.map((k) => ({
            href: k.url,
            label: k.label,
            count: scenes[k.id].count,
            current: k === kind,
          })),
          tabsLabel: 'Kinds of reference',
          body: `<h1>${kind.label}</h1><p class="lead">Every ${kind.one} the repositories document in a table, ${scenes[kind.id].count} in all. The chip leads to the page that says more.</p>${scenes[kind.id].body}`,
        }),
      );
  }
  if (has.glossary)
    write(
      '/glossary/',
      frame({
        title: 'Glossary',
        place: 'glossary',
        tabs: scenes.glossary.tabs,
        tabsLabel: 'Letters',
        body: `<h1>Glossary</h1><p class="lead">${count(scenes.glossary.count, 'term')} from the glossaries of the repositories. A term that several of them explain alike stands once, with all of them named.</p>${scenes.glossary.body}`,
      }),
    );

  write('/map/', frame({ title: 'Map', place: 'map', wide: true, body: mapBody(repos, pages) }));
  const about = {
    repos: 'Every repository, by area',
    pages: 'All pages by title',
    workflows: 'How each tool is meant to be used',
    keys: 'Keys, commands, options and health lines of all tools, one table each',
    glossary: 'The terms of all glossaries',
    map: 'Which repository links to which',
  };
  write(
    '/about/',
    frame({
      title: 'About',
      place: 'about',
      body: `<h1>About this site</h1><p class="lead">A static site, rebuilt from the repositories every night. No account, no tracking, nothing loaded from another host.</p>
<ol class="diagram"><li>Clone the listed repositories without any credentials</li><li>Render README, docs and Vim help</li><li>Turn links between files and repositories into links between pages</li><li>Check links and index the text for search</li><li>Publish with GitHub Pages</li></ol>
<h2 id="places">Places</h2><ul class="cards">${places
        .filter((p) => about[p.id])
        .map((p) => `<li><a href="${p.href}">${p.label}</a><p>${about[p.id]}</p></li>`)
        .join('')}</ul>
<h2 id="reading">Reading</h2><p>Press <kbd>/</kbd> to search everything; the search can be narrowed to an area or a kind of page. A picture opens in a viewer with zoom. The panel on the right holds the outline of a page and the pages it is linked with, in both directions.</p>
<p>Found something wrong in a text? The button <b>Source</b> of each page leads to its file on GitHub.</p>`,
    }),
  );
  write(
    '/404.html',
    frame({
      title: 'Not found',
      body: '<h1>Page not found</h1><p><a href="/">Go to the start page</a> or press <kbd>/</kbd> to search.</p>',
    }),
  );
}

/** Which repository links to which: a ring picture and the same as a table. */
function mapBody(repos, pages) {
  const edges = new Map();
  for (const p of pages.values())
    for (const { page } of p.links) {
      const to = pages.get(page)?.repo.name;
      if (!to || to === p.repo.name) continue;
      if (!edges.has(p.repo.name)) edges.set(p.repo.name, new Set());
      edges.get(p.repo.name).add(to);
    }
  const inbound = new Map(repos.map((r) => [r.name, []]));
  for (const [from, set] of edges) for (const to of set) inbound.get(to).push(from);
  const linked = repos.filter((r) => edges.has(r.name) || inbound.get(r.name).length);
  const at = new Map(
    linked.map((r, i) => {
      const angle = (2 * Math.PI * i) / linked.length - Math.PI / 2;
      return [r.name, { x: Math.cos(angle) * 300, y: Math.sin(angle) * 300, angle }];
    }),
  );
  const n = (v) => v.toFixed(1);
  const lines = [...edges]
    .flatMap(([from, set]) => [...set].map((to) => [at.get(from), at.get(to)]))
    .map(([a, b]) => `<line x1="${n(a.x)}" y1="${n(a.y)}" x2="${n(b.x)}" y2="${n(b.y)}"/>`)
    .join('');
  const nodes = linked
    .map((r) => {
      const { x, y, angle } = at.get(r.name);
      const deg = (angle * 180) / Math.PI;
      const left = Math.cos(angle) < 0;
      return `<a href="/r/${r.name}/"><circle cx="${n(x)}" cy="${n(y)}" r="${n(3 + Math.sqrt(inbound.get(r.name).length))}"/><text transform="translate(${n(x)} ${n(y)}) rotate(${n(left ? deg + 180 : deg)})" x="${left ? -12 : 12}" dy="4" text-anchor="${left ? 'end' : 'start'}">${esc(r.name)}</text></a>`;
    })
    .join('');
  const link = (name) => `<a href="/r/${name}/">${esc(name)}</a>`;
  const rows = linked
    .slice()
    .sort((a, b) => inbound.get(b.name).length - inbound.get(a.name).length)
    .map(
      (r) =>
        `<tr><th scope="row">${link(r.name)}</th><td>${inbound.get(r.name).length}</td><td>${[...(edges.get(r.name) ?? [])].sort().map(link).join(', ')}</td></tr>`,
    )
    .join('');
  return `<h1>Map</h1><p class="lead">Which repository links to which in its documentation. A bigger dot is linked from more repositories.</p>
<svg class="graph" viewBox="-450 -450 900 900" role="img" aria-label="Ring of repositories with their links; the table below holds the same">${lines}${nodes}</svg>
<div class="scroll" role="region" aria-label="Links between repositories" tabindex="0"><table><thead><tr><th scope="col">Repository</th><th scope="col">Linked from</th><th scope="col">Links to</th></tr></thead><tbody>${rows}</tbody></table></div>`;
}

async function index(dist) {
  const pagefind = await import('pagefind');
  const { index: built, errors } = await pagefind.createIndex();
  if (!built) throw new Error(`pagefind: ${errors.join(', ')}`);
  const added = await built.addDirectory({ path: dist });
  if (added.errors.length) throw new Error(`pagefind: ${added.errors.join(', ')}`);
  const written = await built.writeFiles({ outputPath: join(dist, 'pagefind') });
  if (written.errors.length) throw new Error(`pagefind: ${written.errors.join(', ')}`);
  await pagefind.close();
}

/** Every file of the output, names and contents (the search index is gzipped). */
export function scanOutput(dist, pattern) {
  const found = [];
  for (const entry of readdirSync(dist, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile()) continue;
    const file = join(entry.parentPath, entry.name);
    let data = readFileSync(file);
    if (data[0] === 0x1f && data[1] === 0x8b) data = gunzipSync(data);
    const name = file.slice(dist.length).replaceAll('\\', '/');
    if (hasDenied(name, pattern) || hasDenied(data.toString('utf8'), pattern)) found.push(name);
  }
  return found;
}

function readJson(path, fallback) {
  return existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : fallback;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const { fresh, leaks, dead } = await build();
  if (process.argv.includes('--write-baseline')) {
    writeFileSync(join(root, 'dead-links.baseline.json'), `${JSON.stringify(dead, null, 2)}\n`);
  } else if (fresh.length) {
    console.error(`build: new dead links\n  ${fresh.join('\n  ')}`);
    process.exitCode = 1;
  }
  if (leaks.length) {
    console.error(`build: denied words in\n  ${leaks.join('\n  ')}`);
    process.exitCode = 1;
  }
}
