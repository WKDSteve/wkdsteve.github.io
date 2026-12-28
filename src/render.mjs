// Markdown and Vim help to safe HTML, with every link rewritten to stay on the site.
import { posix } from 'node:path';
import GithubSlugger from 'github-slugger';
import MarkdownIt from 'markdown-it';
import sanitize from 'sanitize-html';

const md = new MarkdownIt({ html: true, linkify: true });
md.linkify.set({ fuzzyLink: false, fuzzyEmail: false });

export const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

const IMAGE = /\.(png|jpe?g|gif|webp|avif|svg)$/i;

function safeDecode(s) {
  try {
    return decodeURIComponent(s);
  } catch {
    return s;
  }
}

/**
 * Where a link written in `from` of `repo` leads.
 * Returns { href, page?, anchor?, image?, external? }, { dead: reason } or { hidden: true }.
 */
export function resolveLink(href, repo, from, site) {
  const raw = href.trim();
  if (!raw) return { hidden: true };
  if (/^[a-z][a-z0-9+.-]*:|^\/\//i.test(raw)) return resolveRemote(raw, site);
  const [pathPart, anchor = ''] = raw.split(/#(.*)/s);
  const clean = safeDecode(pathPart.split('?')[0]);
  if (!clean) return { href: `#${anchor}`, page: repo.pages.get(from), anchor };
  let target = clean.startsWith('/') ? clean.slice(1) : posix.join(posix.dirname(from), clean);
  target = posix.normalize(target).replace(/^\.\/|\/$/g, '');
  if (target === '.') target = '';
  // GitHub resolves "../../issues" and the like against the repository's web address
  if (target.startsWith('..'))
    return { href: `https://github.com/${site.owner}/${repo.name}`, external: true };
  return resolveInRepo(repo, target, anchor, site);
}

function resolveInRepo(repo, target, anchor, site) {
  const page =
    repo.pages.get(target) ??
    repo.pages.get(target ? `${target}/README.md` : 'README.md') ??
    repo.pages.get(`${target}/index.md`);
  const hash = anchor ? `#${anchor}` : '';
  if (page) return { href: page + hash, page, anchor };
  if (IMAGE.test(target) && repo.files.has(target))
    return { href: `/_img/${repo.name}/${target}`, image: target };
  const web = `https://github.com/${site.owner}/${repo.name}`;
  if (repo.files.has(target))
    return { href: `${web}/blob/main/${encodeURI(target)}${hash}`, external: true };
  if (repo.dirs.has(target) || target === '')
    return { href: `${web}/tree/main/${encodeURI(target)}`, external: true };
  return { dead: `${repo.name}/${target}` };
}

function resolveRemote(url, site) {
  if (/^mailto:/i.test(url)) return { href: url, external: true };
  if (!/^(https?:)?\/\//i.test(url)) return { hidden: true };
  let parsed;
  try {
    parsed = new URL(url, 'https://x.invalid');
  } catch {
    return { hidden: true };
  }
  const host = parsed.hostname.toLowerCase();
  const owner = site.owner.toLowerCase();
  const [first = '', name = '', kind, , ...rest] = parsed.pathname.split('/').filter(Boolean);
  const github = host === 'github.com' || host === 'raw.githubusercontent.com';
  if (!github || first.toLowerCase() !== owner || !name) return { href: url, external: true };
  const repo = site.repos.get(name.replace(/\.git$/, '').toLowerCase());
  // a repository that is not on the allowlist is never linked
  if (!repo) return { hidden: true };
  const anchor = parsed.hash.slice(1);
  if (host === 'raw.githubusercontent.com') {
    const path = safeDecode([...parsed.pathname.split('/').slice(4)].join('/'));
    if (IMAGE.test(path) && repo.files.has(path))
      return { href: `/_img/${repo.name}/${path}`, image: path, repo };
    return { href: url, external: true };
  }
  if (!kind)
    return { href: repo.pages.get('README.md') ?? url, page: repo.pages.get('README.md'), anchor };
  if (kind === 'blob' || kind === 'tree') {
    const path = safeDecode(rest.join('/'));
    const found = resolveInRepo(repo, path, anchor, site);
    // another repository may be renamed under us: keep the GitHub link rather than fail
    return found.dead ? { href: url, external: true } : { ...found, repo };
  }
  return { href: url, external: true };
}

/** `ctx` collects: links (page targets), images, dead. */
export function renderMarkdown(source, repo, from, site, ctx) {
  const slugger = new GithubSlugger();
  const tokens = md.parse(source, {});
  const headings = [];
  for (let i = 0; i < tokens.length; i++) {
    if (tokens[i].type !== 'heading_open') continue;
    const text = tokens[i + 1].children
      .filter((t) => t.type === 'text' || t.type === 'code_inline')
      .map((t) => t.content)
      .join('');
    const id = slugger.slug(text);
    tokens[i].attrSet('id', id);
    headings.push({ level: Number(tokens[i].tag[1]), text, id });
  }
  return {
    html: clean(md.renderer.render(tokens, md.options, {}), repo, from, site, ctx),
    headings,
  };
}

function link(value, repo, from, site, ctx) {
  const to = resolveLink(value, repo, from, site);
  if (to.dead) ctx.dead.push({ from: `${repo.name}/${from}`, to: to.dead });
  if (to.image) ctx.images.set(to.href, { repo: to.repo ?? repo, path: to.image });
  if (to.page) ctx.links.push({ page: to.page, anchor: to.anchor });
  return to;
}

function clean(html, repo, from, site, ctx) {
  const out = sanitize(html, {
    allowedTags: [
      ...sanitize.defaults.allowedTags.filter((t) => t !== 'iframe'),
      'img',
      'h1',
      'h2',
      'details',
      'summary',
      'picture',
      'del',
      'ins',
      'kbd',
      'sup',
      'sub',
    ],
    allowedAttributes: {
      a: ['href', 'id', 'name', 'title', 'class', 'rel'],
      img: ['src', 'alt', 'width', 'height', 'title', 'loading'],
      '*': ['id', 'align', 'colspan', 'rowspan', 'open', 'start'],
      code: ['class'],
    },
    allowedSchemes: ['http', 'https', 'mailto'],
    transformTags: {
      a: (tagName, attribs) => {
        const { href, ...rest } = attribs;
        if (href === undefined) return { tagName, attribs: rest };
        const to = link(href, repo, from, site, ctx);
        if (to.hidden || to.dead) return { tagName: 'span', attribs: {} };
        return {
          tagName,
          attribs: { ...rest, href: to.href, ...(to.external ? { rel: 'noreferrer' } : {}) },
        };
      },
      img: (tagName, attribs) => {
        const to = link(attribs.src ?? '', repo, from, site, ctx);
        // no picture is loaded from somewhere else: the page must not tell other hosts who reads it
        if (!to.image) return { tagName: 'span', attribs: {} };
        return { tagName, attribs: { ...attribs, src: to.href, loading: 'lazy' } };
      },
    },
  });
  return (
    out
      // what is left of removed badges
      .replace(/<a [^>]*>\s*<span>\s*<\/span>\s*<\/a>/g, '')
      .replace(/<span>\s*<\/span>/g, '')
      .replace(/<p>\s*<\/p>/g, '')
      // wide tables scroll on their own and can be reached with the keyboard
      .replace(
        /<table/g,
        '<div class="scroll" role="region" aria-label="Table" tabindex="0"><table',
      )
      .replace(/<\/table>/g, '</table></div>')
      .replace(/<pre>/g, '<pre tabindex="0">')
  );
}

const TAG_DEF = /(?<=^|\s)\*([^\s*|]+)\*(?=\s|$)/gm;

/** Vim help stays preformatted; *tags* become anchors and |links| to tags of the same repo become links. */
export function renderHelp(source, page, tags) {
  // matched on the raw text: a tag like 'option' must stay the same in the anchor and in the link
  const token = new RegExp(`${TAG_DEF.source}|\\|([^\\s|]+)\\|`, 'gm');
  let html = '';
  let end = 0;
  for (const match of source.matchAll(token)) {
    const [all, anchor, ref] = match;
    const at = tags.get(ref);
    let out = esc(all);
    if (anchor) out = `<b id="${esc(anchor)}">*${esc(anchor)}*</b>`;
    else if (at)
      out = `<a href="${at === page ? '' : at}#${encodeURIComponent(ref)}">${esc(ref)}</a>`;
    html += esc(source.slice(end, match.index)) + out;
    end = match.index + all.length;
  }
  return `<pre class="help">${html}${esc(source.slice(end))}</pre>`;
}

export function helpTags(source) {
  return [...source.matchAll(TAG_DEF)].map((m) => m[1]);
}
