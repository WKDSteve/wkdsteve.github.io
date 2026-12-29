// Markdown and Vim help to safe HTML, with every link rewritten to stay on the site.
import { randomUUID } from 'node:crypto';
import { closeSync, openSync, readSync } from 'node:fs';
import { join, posix } from 'node:path';
import GithubSlugger from 'github-slugger';
import hljs from 'highlight.js/lib/common';
import http from 'highlight.js/lib/languages/http';
import powershell from 'highlight.js/lib/languages/powershell';
import vim from 'highlight.js/lib/languages/vim';
import MarkdownIt from 'markdown-it';
import sanitize from 'sanitize-html';
import { diagramFigure } from './diagrams.mjs';

hljs.registerLanguage('vim', vim);
hljs.registerLanguage('powershell', powershell);
hljs.registerLanguage('http', http);

// names a fence may carry for a language the highlighter knows under another one
const LANGS = {
  sh: 'bash',
  zsh: 'bash',
  ps1: 'powershell',
  jsonc: 'json',
  viml: 'vim',
  'ascii-c': 'c',
};

const md = new MarkdownIt({
  html: true,
  linkify: true,
  highlight(code, name) {
    const lang = LANGS[name.toLowerCase()] ?? name.toLowerCase();
    if (!hljs.getLanguage(lang)) return '';
    const html = hljs.highlight(code, { language: lang, ignoreIllegals: true }).value;
    // LuaLS annotations are comments to the highlighter: the tag and the name it declares stand out
    return lang === 'lua'
      ? html.replace(
          /(<span class="hljs-comment">---)@(\w+)( +)?([\w.]+)?/g,
          (_, open, tag, gap = '', name = '') =>
            `${open}<span class="hljs-doctag">@${tag}</span>${gap}${name ? `<span class="hljs-title">${name}</span>` : ''}`,
        )
      : html;
  },
});
md.core.ruler.push('site_blocks', (state) => {
  const { tokens } = state;
  for (let i = 0; i < tokens.length; i++) {
    const inline = tokens[i + 2];
    const first = inline?.type === 'inline' ? inline.children[0] : null;
    if (first?.type !== 'text' || tokens[i + 1].type !== 'paragraph_open') continue;
    if (tokens[i].type === 'list_item_open') {
      // GitHub task lists: "- [ ] open" and "- [x] done"
      const box = /^\[([ xX])\] /.exec(first.content);
      if (!box) continue;
      first.content = first.content.slice(box[0].length);
      const input = new state.Token('html_inline', '', 0);
      input.content = `<input type="checkbox" disabled${box[1] === ' ' ? '' : ' checked'}> `;
      inline.children.unshift(input);
      tokens[i].attrSet('class', 'task');
    } else if (tokens[i].type === 'blockquote_open') {
      // GitHub alerts: "> [!NOTE]" and its four siblings
      const kind = /^\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]\s*/.exec(first.content);
      if (!kind) continue;
      first.content = first.content.slice(kind[0].length);
      if (!first.content && inline.children[1]?.type === 'softbreak') inline.children.splice(1, 1);
      const title = new state.Token('html_inline', '', 0);
      const name = kind[1].toLowerCase();
      title.content = `<strong class="alert-title">${name[0].toUpperCase()}${name.slice(1)}</strong> `;
      inline.children.unshift(title);
      tokens[i].attrSet('class', `alert alert-${name}`);
    }
  }
});

md.linkify.set({ fuzzyLink: false, fuzzyEmail: false });

export const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

const IMAGE = /\.(png|jpe?g|gif|webp|avif|svg)$/i;
// what a page may link to or play and the site then serves itself
const FILE = /\.(pdf|mp4|webm)$/i;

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
  if (FILE.test(target) && repo.files.has(target))
    return { href: `/_files/${repo.name}/${target}`, file: target };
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

/** Width and height of a PNG or GIF, read from its first bytes; nothing for other formats. */
export function pictureSize(file) {
  let fd;
  try {
    fd = openSync(file, 'r');
    const head = Buffer.alloc(24);
    if (readSync(fd, head, 0, 24, 0) < 24) return null;
    if (head.toString('latin1', 1, 4) === 'PNG')
      return { width: head.readUInt32BE(16), height: head.readUInt32BE(20) };
    if (head.toString('latin1', 0, 3) === 'GIF')
      return { width: head.readUInt16LE(6), height: head.readUInt16LE(8) };
    return null;
  } catch {
    return null;
  } finally {
    if (fd !== undefined) closeSync(fd);
  }
}

/** `ctx` collects: links (page targets), images, files, dead. */
export function renderMarkdown(source, repo, from, site, ctx) {
  const slugger = new GithubSlugger();
  // front matter is data about the file, not text of the page
  const tokens = md.parse(source.replace(/^\uFEFF?---\r?\n[\s\S]*?\r?\n---\r?\n/, ''), {});
  const headings = [];
  // a Mermaid block is drawn now and put in after the cleaning: the cleaner of the text knows no SVG, the
  // drawing has a cleaner of its own
  const mark = `diagram-${randomUUID()}-`;
  const figures = [];
  for (let i = 0; i < tokens.length; i++) {
    if (tokens[i].type === 'fence' && /^mermaid\b/i.test(tokens[i].info.trim())) {
      figures.push(diagramFigure(tokens[i].content, `dg-${figures.length + 1}`, ctx.warn));
      const block = new tokens[i].constructor('html_block', '', 0);
      block.content = `<p>${mark}${figures.length - 1}</p>\n`;
      tokens[i] = block;
      continue;
    }
    if (tokens[i].type !== 'heading_open') continue;
    const text = tokens[i + 1].children
      .filter((t) => t.type === 'text' || t.type === 'code_inline')
      .map((t) => t.content)
      .join('');
    const id = slugger.slug(text);
    const level = Number(tokens[i].tag[1]);
    tokens[i].attrSet('id', id);
    headings.push({ level, text, id });
    if (level === 1 || !text) continue;
    // a link to the section itself, always there: nothing on these pages waits for a hover
    const link = new tokens[i].constructor('html_inline', '', 0);
    link.content = ` <a class="anchor" href="#${esc(id)}" aria-label="Link to this section" data-pagefind-ignore>#</a>`;
    tokens[i + 1].children.push(link);
  }
  let html = clean(md.renderer.render(tokens, md.options, {}), repo, from, site, ctx);
  figures.forEach((figure, i) => {
    html = html.replace(`<p>${mark}${i}</p>`, () => figure);
  });
  return { html, headings };
}

function link(value, repo, from, site, ctx) {
  const to = resolveLink(value, repo, from, site);
  if (to.dead) ctx.dead.push({ from: `${repo.name}/${from}`, to: to.dead });
  if (to.image) ctx.images.set(to.href, { repo: to.repo ?? repo, path: to.image });
  if (to.file) ctx.files?.set(to.href, { repo: to.repo ?? repo, path: to.file });
  if (to.page) ctx.links.push({ page: to.page, anchor: to.anchor });
  return to;
}

function clean(html, repo, from, site, ctx) {
  const media = (tagName, attribs) => {
    const to = attribs.src ? link(attribs.src, repo, from, site, ctx) : null;
    if (attribs.src && !to.file) return { tagName: 'span', attribs: {} };
    const { src, autoplay, ...rest } = attribs;
    return {
      tagName,
      attribs: {
        ...rest,
        ...(to ? { src: to.href } : {}),
        ...(tagName === 'video' ? { controls: '', preload: 'metadata' } : {}),
      },
    };
  };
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
      'input',
      'video',
      'source',
    ],
    allowedAttributes: {
      a: ['href', 'id', 'name', 'title', 'rel', 'class', 'aria-label', 'data-pagefind-ignore'],
      img: ['src', 'alt', 'width', 'height', 'title', 'loading'],
      input: ['type', 'disabled', 'checked'],
      video: ['src', 'controls', 'preload', 'width', 'height', 'muted', 'loop'],
      source: ['src', 'type'],
      '*': ['id', 'align', 'colspan', 'rowspan', 'open', 'start'],
      li: ['class'],
      blockquote: ['class'],
      strong: ['class'],
      span: ['class'],
      code: ['class'],
    },
    // a class only where this renderer writes one itself, and only those: a repository cannot dress its text
    // as a part of the page frame
    allowedClasses: {
      a: ['anchor'],
      li: ['task'],
      blockquote: ['alert', 'alert-*'],
      strong: ['alert-title'],
      span: ['hljs-*'],
      code: ['language-*'],
    },
    allowedSchemes: ['http', 'https', 'mailto'],
    // a form control of a repository is never one of ours: only the box of a task list stays
    exclusiveFilter: (frame) => frame.tag === 'input' && frame.attribs.type !== 'checkbox',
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
        // the real size keeps the text from jumping while pictures load
        const size =
          attribs.width || attribs.height
            ? null
            : pictureSize(join((to.repo ?? repo).dir, to.image));
        return {
          tagName,
          attribs: {
            ...attribs,
            src: to.href,
            loading: 'lazy',
            ...(size ? { width: String(size.width), height: String(size.height) } : {}),
          },
        };
      },
      input: (tagName, attribs) => ({
        tagName,
        attribs: {
          type: attribs.type ?? '',
          disabled: '',
          ...('checked' in attribs ? { checked: '' } : {}),
        },
      }),
      video: media,
      source: media,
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
      // a code block says which language it holds
      .replace(
        /<pre><code class="language-([\w+#.-]+)">/g,
        '<pre tabindex="0" data-lang="$1"><code>',
      )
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

/**
 * The sections of a help file: a title line that ends in a *tag*, right below a ruler of = or -.
 * The tag is the anchor renderHelp writes anyway.
 */
export function helpHeadings(source) {
  const lines = source.split(/\r?\n/);
  const out = [];
  for (let i = 1; i < lines.length; i++) {
    const ruler = /^(=|-){20,}\s*$/.exec(lines[i - 1]);
    const title = /^(\S.*?)\s+\*([^\s*]+)\*\s*$/.exec(lines[i]);
    if (!ruler || !title) continue;
    const text = title[1].replace(/\s+\*[^\s*]+\*/g, '').trim();
    out.push({ level: ruler[1] === '=' ? 2 : 3, text, id: title[2] });
  }
  return out;
}
