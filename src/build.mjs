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
import { collectRepo } from './collect.mjs';
import { denyPattern, hasDenied, loadDeny, redact } from './deny.mjs';
import { layout, SITE_NAME } from './layout.mjs';
import { esc, helpTags, renderHelp, renderMarkdown } from './render.mjs';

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
  log = console.log,
} = {}) {
  const pattern = denyPattern(deny);
  const frame = (options) => layout({ areas: allow.groups, ...options });
  const chosen = allow.repos.filter((r) => !only?.length || only.includes(r.name));
  for (const r of chosen)
    if (hasDenied(r.name, pattern)) throw new Error(`repos.allow.json holds a denied name`);
  const missing = chosen.filter((r) => !existsSync(join(reposDir, r.name, '.git')));
  if (missing.length) throw new Error(`not fetched: ${missing.map((r) => r.name).join(', ')}`);

  const repos = chosen.map((r) => ({ ...collectRepo(reposDir, r.name, pattern), group: r.group }));
  const site = { owner: allow.owner, repos: new Map(repos.map((r) => [r.name.toLowerCase(), r])) };
  rmSync(dist, { recursive: true, force: true });

  // first pass: render every page, collect links, pictures, anchors
  const ctx = { dead: [], images: new Map() };
  const pages = new Map();
  for (const repo of repos) {
    const tags = new Map();
    const sources = new Map();
    for (const [path, url] of repo.pages) {
      sources.set(path, readFileSync(join(repo.dir, path), 'utf8'));
      if (path.endsWith('.txt')) for (const tag of helpTags(sources.get(path))) tags.set(tag, url);
    }
    for (const [path, url] of repo.pages) {
      const links = [];
      const source = sources.get(path);
      const help = path.endsWith('.txt');
      const { html, headings } = help
        ? { html: renderHelp(source, url, tags), headings: [] }
        : renderMarkdown(source, repo, path, site, { ...ctx, links });
      const h1 = headings.find((h) => h.level === 1)?.text;
      const file = path
        .split('/')
        .pop()
        .replace(/\.(md|txt)$/i, '');
      const title = help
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
        headings,
        links,
        anchors,
        help,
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

  const write = (url, html) => {
    const file = join(dist, decodeURIComponent(url), url.endsWith('.html') ? '' : 'index.html');
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, html);
  };

  for (const page of pages.values()) {
    const { repo } = page;
    const crumbs = `<p class="crumbs" data-pagefind-ignore><a href="/">Start</a> › <a href="/r/${repo.name}/">${esc(repo.name)}</a></p>`;
    const from = [...(back.get(page.url) ?? [])].map((u) => pages.get(u));
    const backlinks = from.length
      ? `<section class="backlinks" data-pagefind-ignore><h2>What links here (${from.length})</h2><ul>${from
          .map((p) => `<li><a href="${p.url}">${esc(p.repo.name)} › ${esc(p.title)}</a></li>`)
          .join('')}</ul></section>`
      : '';
    const source = `https://github.com/${allow.owner}/${repo.name}/blob/main/${encodeURI(page.path)}`;
    const heading = /<h1[ >]/.test(page.html) ? '' : `<h1>${esc(page.title)}</h1>`;
    const map = repo.files.has('docs/map/index.html')
      ? `<li><a href="https://${allow.owner.toLowerCase()}.github.io/${repo.name}/">Module map</a></li>`
      : '';
    const toc = page.headings.filter((h) => h.level === 2 || h.level === 3);
    const aside = `<aside class="side" aria-label="About this page">
${toc.length > 1 ? `<h2>On this page</h2><ul>${toc.map((h) => `<li><a href="#${esc(redact(h.id, pattern))}">${esc(redact(h.text, pattern))}</a></li>`).join('')}</ul>` : ''}
<h2>${esc(repo.name)}</h2><ul><li>${esc(repo.group)}</li>${map}<li><a href="${source}" rel="noreferrer">View on GitHub</a></li></ul></aside>`;
    write(
      page.url,
      frame({
        title: `${page.title} · ${repo.name}`,
        nav: repoNav(repo, pages, page.url),
        aside,
        body: `${crumbs}<span hidden data-pagefind-meta="title">${esc(`${repo.name} › ${page.title}`)}</span>${heading}${page.html}${backlinks}`,
        index: true,
        group: repo.group,
        kind: kindOf(page),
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
          nav: repoNav(repo, pages, url),
          body: `<h1>${esc(repo.name)}</h1><p>This repository has no README. Its pages are in the list.</p>`,
        }),
      );
  }

  writeOverviews({ repos, pages, allow, write, frame });

  for (const [url, { repo, path }] of ctx.images) {
    if (hasDenied(path, pattern)) continue;
    const to = join(dist, url);
    mkdirSync(dirname(to), { recursive: true });
    cpSync(join(repo.dir, path), to);
  }
  cpSync(join(root, 'src', 'assets'), join(dist, '_assets'), { recursive: true });
  writeFileSync(join(dist, '.nojekyll'), '');

  if (search) await index(dist);

  const key = (d) => `${d.from} -> ${d.to}`;
  const dead = [...new Set(ctx.dead.map((d) => redact(key(d), pattern)))].sort();
  const known = new Set(baseline);
  const fresh = dead.filter((d) => !known.has(d));
  const leaks = scanOutput(dist, pattern);
  log(`build: ${repos.length} repositories, ${pages.size} pages, ${ctx.images.size} pictures`);
  log(
    `build: ${dead.length} dead links (${fresh.length} new), ${leaks.length} files with a denied word`,
  );
  return { pages, dead, fresh, leaks, back };
}

function kindOf({ help, path }) {
  if (help) return 'help';
  if (/(^|\/)glossary\.md$/i.test(path)) return 'glossary';
  return /(^|\/)readme\.md$/i.test(path) ? 'readme' : 'docs';
}

function repoNav(repo, pages, current) {
  const groups = new Map();
  for (const [path, url] of repo.pages) {
    const folder = path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '';
    if (!groups.has(folder)) groups.set(folder, []);
    groups.get(folder).push(pages.get(url) ?? { url, title: path });
  }
  const lists = [...groups.keys()]
    .sort()
    .map((folder) => {
      const items = groups
        .get(folder)
        .sort((a, b) => a.title.localeCompare(b.title, 'en'))
        .map(
          (p) =>
            `<li><a href="${p.url}"${p.url === current ? ' aria-current="page"' : ''}>${esc(p.title)}</a></li>`,
        )
        .join('');
      return `${folder ? `<h2>${esc(folder)}</h2>` : ''}<ul>${items}</ul>`;
    })
    .join('');
  return `<nav class="side" aria-label="Pages of ${esc(repo.name)}"><details open><summary>Pages of ${esc(repo.name)}</summary>${lists}</details></nav>`;
}

function writeOverviews({ repos, pages, allow, write, frame }) {
  const summary = (repo) => {
    const readme = pages.get(`/r/${repo.name}/`);
    // status banners are quoted blocks: not what the repository is about
    const body = readme?.html.replace(/<blockquote>[\s\S]*?<\/blockquote>/g, '');
    const text = [...(body?.matchAll(/<p>([\s\S]*?)<\/p>/g) ?? [])]
      .map((m) => m[1].replace(/<[^>]*>/g, '').trim())
      .find((t) => t.length > 30);
    return text
      ? text.length > 160
        ? `${text.slice(0, 157).replace(/\s+\S*$|&[^;]*$/, '')}…`
        : text
      : '';
  };
  const sections = allow.groups
    .map((group) => {
      const list = repos.filter((r) => r.group === group);
      if (!list.length) return '';
      return `<h2>${esc(group)}</h2><ul class="cards">${list
        .map((r) => `<li><a href="/r/${r.name}/">${esc(r.name)}</a><p>${summary(r)}</p></li>`)
        .join('')}</ul>`;
    })
    .join('');
  write(
    '/',
    frame({
      title: SITE_NAME,
      body: `<h1>${SITE_NAME}</h1><p>The READMEs and documentation of ${repos.length} open repositories, linked with each other and searchable. ${pages.size} pages, built from their <code>main</code> branches.</p>${sections}`,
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
  write(
    '/a-z/',
    frame({
      title: 'All pages',
      body: `<h1>All pages</h1><p>${keys.map((k) => `<a href="#l-${k}">${k}</a>`).join(' ')}</p>${keys
        .map(
          (k) =>
            `<h2 id="l-${k}">${k}</h2><ul>${letters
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

  write('/map/', frame({ title: 'Map', body: mapBody(repos, pages) }));
  write(
    '/about/',
    frame({
      title: 'About',
      body: `<h1>About this site</h1><p>It is a static site, rebuilt from the repositories. No account, no tracking.</p>
<ol class="diagram"><li>Clone the listed repositories without any credentials</li><li>Render README, docs and Vim help</li><li>Turn links between files and repositories into links between pages</li><li>Check links and index the text for search</li><li>Publish with GitHub Pages</li></ol>
<p>Found something wrong in a text? Each page has a link to its source on GitHub.</p>`,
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
  return `<h1>Map</h1><p>Which repository links to which in its documentation. A bigger dot is linked from more repositories.</p>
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
