// The page frame, built like the shell of the desktop apps: a title row, a rail for the places of the site, a
// side panel for what belongs to the place, a strip of tabs, the content, a panel for the single page and a
// status row. One inline script (stored choices before first paint), everything else from /_assets/.
import { createHash } from 'node:crypto';
import { esc } from './render.mjs';

export const SITE_NAME = 'wkd docs';

/** The site that shows the plugins and apps themselves; it links here, and this site links back. */
export const WORKSHOP = 'https://wkdsteve.github.io/wkd/';

// what a page is, as the search filter names it
export const KINDS = [
  ['readme', 'README'],
  ['docs', 'Documentation'],
  ['help', 'Vim help'],
  ['workflow', 'Workflow'],
  ['glossary', 'Glossary'],
];

const svg = (paths) =>
  `<svg class="ico" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`;

export const ICONS = {
  repos: svg(
    '<rect x="3.5" y="3.5" width="7" height="7" rx="1.5"/><rect x="13.5" y="3.5" width="7" height="7" rx="1.5"/><rect x="3.5" y="13.5" width="7" height="7" rx="1.5"/><rect x="13.5" y="13.5" width="7" height="7" rx="1.5"/>',
  ),
  pages: svg('<path d="M8 6h12M8 12h12M8 18h12"/><path d="M4 6h.01M4 12h.01M4 18h.01"/>'),
  workflows: svg(
    '<circle cx="6" cy="6" r="2.5"/><circle cx="18" cy="18" r="2.5"/><path d="M8.5 6H14a4 4 0 0 1 4 4v5.5"/>',
  ),
  keys: svg(
    '<rect x="2.5" y="6" width="19" height="12" rx="2"/><path d="M6.5 10h.01M10 10h.01M13.5 10h.01M17 10h.01M7 14h10"/>',
  ),
  glossary: svg(
    '<path d="M5 4.5h11a3 3 0 0 1 3 3V20H8a3 3 0 0 1-3-3z"/><path d="M5 17a3 3 0 0 1 3-3h11"/><path d="M9 8.5h6"/>',
  ),
  map: svg(
    '<circle cx="12" cy="5" r="2.2"/><circle cx="5" cy="18" r="2.2"/><circle cx="19" cy="18" r="2.2"/><path d="M10.9 6.9 6.1 16M13.1 6.9l4.8 9.1M7.2 18h9.6"/>',
  ),
  about: svg('<circle cx="12" cy="12" r="8.5"/><path d="M12 11v5.5M12 7.6h.01"/>'),
  search: svg('<circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/>'),
  fold: svg('<rect x="3.5" y="4.5" width="17" height="15" rx="2"/><path d="M9.5 4.5v15"/>'),
  panel: svg('<rect x="3.5" y="4.5" width="17" height="15" rx="2"/><path d="M14.5 4.5v15"/>'),
  more: svg('<path d="M5 12h.01M12 12h.01M19 12h.01" stroke-width="3"/>'),
  close: svg('<path d="m6 6 12 12M18 6 6 18"/>'),
  out: svg(
    '<path d="M14 4.5h5.5V10M19.5 4.5 11 13"/><path d="M19 14v4.5a1 1 0 0 1-1 1H5.5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1H10"/>',
  ),
  help: svg(
    '<circle cx="12" cy="12" r="8.5"/><path d="M9.6 9.4a2.5 2.5 0 1 1 3.6 2.3c-.8.4-1.2 1-1.2 1.8M12 16.6h.01"/>',
  ),
  theme: svg(
    '<circle cx="12" cy="12" r="8.5"/><path d="M12 3.5v17a8.5 8.5 0 0 0 0-17z" fill="currentColor"/>',
  ),
};

/** The places of the site, in the order of the rail. A page list of the build says which of them exist. */
export const PLACES = [
  { id: 'repos', href: '/', label: 'Repos' },
  { id: 'pages', href: '/a-z/', label: 'Pages' },
  { id: 'workflows', href: '/workflows/', label: 'Workflows' },
  { id: 'keys', href: '/keys/', label: 'Reference' },
  { id: 'glossary', href: '/glossary/', label: 'Glossary' },
  { id: 'map', href: '/map/', label: 'Map' },
  { id: 'about', href: '/about/', label: 'About' },
];

// Runs before the first paint: the colour scheme and what is folded, as the visitor left it.
const BOOT = `try{var d=document.documentElement,t=localStorage.getItem("color-scheme"),s=JSON.parse(localStorage.getItem("shell")||"{}");if(t==="light"||t==="dark")document.querySelector('meta[name="color-scheme"]').content=t;for(var k in{rail:1,side:1,insp:1})if(typeof s[k]==="string"&&/^[a-z]+$/.test(s[k]))d.setAttribute("data-"+k,s[k])}catch(e){}`;
const BOOT_HASH = createHash('sha256').update(BOOT).digest('base64');

const CSP = [
  "default-src 'self'",
  `script-src 'self' 'wasm-unsafe-eval' 'sha256-${BOOT_HASH}'`,
  "style-src 'self'",
  "img-src 'self'",
  "media-src 'self'",
  "connect-src 'self'",
  "frame-src 'self'",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'self'",
].join('; ');

const tab = (t) =>
  `<a class="tab" href="${esc(t.href)}"${t.current ? ` aria-current="${t.href.startsWith('#') ? 'true' : 'page'}"` : ''}>${esc(t.label)}${t.count === undefined ? '' : ` <span class="n">${t.count}</span>`}</a>`;

const panel = (p, cls, id, tag) =>
  p
    ? `<${tag} class="${cls} panel" id="${id}" aria-label="${esc(p.label)}" tabindex="-1">
<div class="panel-head"><span>${esc(p.head ?? p.label)}</span><button type="button" class="icon-btn" data-close="${id}" aria-label="Close: ${esc(p.label)}" hidden>${ICONS.close}</button></div>
${p.html}</${tag}>`
    : '';

/**
 * `place`: the id of the rail entry the page belongs to. `side` and `insp`: the two panels as
 * { label, head, short, html }. `tabs`: [{ href, label, current, count }]. `actions`: html of the buttons that act
 * on the shown page. `status`: html of the fields of the status row. `places`: the rail entries that have a page.
 * `wide`: the content is a sheet of tiles or a table and takes the room, not the reading width; `cls` names
 * the class of the content itself. `description`: one sentence about the page, already escaped as text of a
 * page (it goes into the head, for search engines and the preview of a shared link); `image`: the full address
 * of the picture of that preview; `canonical`: the full address of the page itself.
 */
/** Text that is escaped for a page, made safe inside a quoted attribute too. */
const attr = (text) => text.replace(/\s+/g, ' ').replace(/"/g, '&quot;');

/** What a search engine and the preview of a shared link read: a description, and the Open Graph fields. */
function preview(title, description, image) {
  const said = description ? attr(description) : '';
  return [
    said && `<meta name="description" content="${said}">`,
    `<meta property="og:title" content="${esc(title)}">`,
    said && `<meta property="og:description" content="${said}">`,
    '<meta property="og:type" content="website">',
    `<meta property="og:site_name" content="${SITE_NAME}">`,
    image && `<meta property="og:image" content="${esc(image)}">`,
    '<meta name="twitter:card" content="summary">',
  ]
    .filter(Boolean)
    .map((line) => `${line}\n`)
    .join('');
}

export function layout({
  title,
  body,
  description = '',
  image = '',
  canonical = '',
  place = '',
  side = null,
  insp = null,
  tabs = [],
  tabsLabel = 'Sections',
  actions = '',
  status = '',
  index = false,
  group = '',
  kind = '',
  repo = '',
  areas = [],
  places = PLACES,
  wide = false,
  cls = wide ? 'sheet' : 'doc',
}) {
  const filters = group
    ? `<span hidden data-pagefind-filter="area">${esc(group)}</span><span hidden data-pagefind-filter="kind">${esc(kind)}</span>${repo ? `<span hidden data-pagefind-filter="repository">${esc(repo)}</span>` : ''}`
    : '';
  const main = `<main id="main"${index ? ' data-pagefind-body' : ''}><div class="${cls}">${filters}${body}</div></main>`;
  // a phone shows five targets with the search in the middle; the places after the third are behind "More"
  const extra = places.slice(3).some((p) => p.id === place);
  const entries = places.map(
    (p, i) =>
      `<a class="r${i > 2 ? ' r-extra' : ''}" href="${p.href}"${p.id === place ? ' aria-current="page"' : ''}>${ICONS[p.id]}<span>${p.label}</span></a>`,
  );
  entries.splice(
    2,
    0,
    `<button type="button" class="r rail-search" id="ui--search-tab" hidden>${ICONS.search}<span>Search</span></button>`,
  );
  entries.push(
    `<a class="r r-more" href="/about/#places"${extra ? ' aria-current="true"' : ''}>${ICONS.more}<span>More</span></a>`,
  );
  const rail = entries.join('\n');
  const strip =
    tabs.length || actions || side || insp
      ? `<div class="tabs">
${side ? `<a class="btn to-side" id="ui--side-open" href="#ui--side">${ICONS.fold}<span>${esc(side.short ?? 'Pages')}</span></a>` : ''}
${tabs.length ? `<nav class="strip" aria-label="${esc(tabsLabel)}">${tabs.map(tab).join('')}</nav>` : '<span class="strip"></span>'}
<div class="acts">${actions}${insp ? `<a class="btn to-insp" id="ui--insp-open" href="#ui--insp">${ICONS.panel}<span>${esc(insp.short ?? 'Outline')}</span></a>` : ''}</div>
</div>`
      : '';
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${CSP}">
<meta name="referrer" content="strict-origin-when-cross-origin">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="color-scheme" content="light dark">
<script>${BOOT}</script>
<title>${esc(title === SITE_NAME ? title : `${title} · ${SITE_NAME}`)}</title>
${preview(title, description, image)}${canonical ? `<link rel="canonical" href="${esc(canonical)}">\n` : ''}<link rel="icon" href="/favicon.ico" sizes="32x32">
<link rel="icon" href="/_assets/icons/icon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="/_assets/icons/apple-touch-icon.png">
<link rel="manifest" href="/site.webmanifest">
<meta name="theme-color" content="#0f6e56">
<link rel="stylesheet" href="/_assets/site.css">
<script type="module" src="/_assets/site.js"></script>
</head>
<body>
<a class="skip" href="#main">Skip to content</a>
<div class="shell-box">
<div class="shell${side ? ' has-side' : ''}${insp ? ' has-insp' : ''}${strip ? ' has-tabs' : ''}">
<header class="bar">
<a class="brand" href="/"><img src="/_assets/icons/icon.svg" width="20" height="20" alt="">${SITE_NAME}</a>
<a class="to-wkd" href="${WORKSHOP}" title="The workshop: what the plugins and apps look like">wkd<span aria-hidden="true"> ↗</span></a>
<span class="grow"></span>
<button type="button" class="field" id="ui--search-open" hidden>${ICONS.search}<span>Search</span><kbd>/</kbd></button>
<button type="button" class="btn" id="ui--theme" hidden>${ICONS.theme}<span>Theme: system</span></button>
</header>
<nav class="rail" aria-label="Site">
${rail}
<button type="button" class="r rail-fold" id="ui--rail-fold" aria-pressed="false" hidden>${ICONS.fold}<span>Fold</span></button>
</nav>
${strip}
${main}
${panel(insp, 'insp', 'ui--insp', 'aside')}
${panel(side, 'side', 'ui--side', 'nav')}
<footer class="status">
${status}
<span class="grow"></span>
<button type="button" class="st" id="ui--keys-open" commandfor="ui--keys" command="show-modal" hidden>${ICONS.help}<span>Keys and help</span></button>
</footer>
</div>
</div>
<dialog id="ui--search" class="float" closedby="any" aria-label="Search">
<form method="dialog"><button class="btn">Close</button></form>
<search>
<label for="ui--q">Search all documentation</label>
<input id="ui--q" type="search" autocomplete="off" autocorrect="off" autocapitalize="none" spellcheck="false" autofocus>
<div class="filters">
<div><label for="ui--area">Area</label><select id="ui--area"><option value="">All areas</option>${areas.map((a) => `<option>${esc(a)}</option>`).join('')}</select></div>
<div><label for="ui--kind">Kind</label><select id="ui--kind"><option value="">All kinds</option>${KINDS.map(([value, text]) => `<option value="${value}">${text}</option>`).join('')}</select></div>
</div>
</search>
<p id="ui--status" role="status"></p>
<ol id="ui--results"></ol>
</dialog>
<dialog id="ui--keys" class="float" closedby="any" aria-labelledby="ui--keys-title">
<form method="dialog"><button class="btn">Close</button></form>
<h2 id="ui--keys-title">Keys and help</h2>
<dl class="keys">
<dt><kbd>/</kbd> or <kbd>Ctrl</kbd> <kbd>K</kbd></dt><dd>Search all documentation</dd>
<dt><kbd>Esc</kbd></dt><dd>Close a dialog, a panel or the picture viewer</dd>
<dt><kbd>←</kbd> <kbd>→</kbd></dt><dd>Previous and next picture in the viewer</dd>
<dt><kbd>+</kbd> <kbd>-</kbd> <kbd>0</kbd></dt><dd>Zoom in the viewer: in, out, fit</dd>
</dl>
<p>Every page is built from a file of its repository; the status row names it. A mistake in a text is fixed there.</p>
</dialog>
</body>
</html>
`;
}
