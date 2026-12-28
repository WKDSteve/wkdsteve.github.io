// The page frame. One inline script (theme before first paint), everything else from /_assets/.
import { createHash } from 'node:crypto';
import { esc } from './render.mjs';

export const SITE_NAME = 'wkd docs';

// what a page is, as the search filter names it
export const KINDS = [
  ['readme', 'README'],
  ['docs', 'Documentation'],
  ['help', 'Vim help'],
  ['glossary', 'Glossary'],
];

const BOOT = `try{var t=localStorage.getItem("color-scheme");if(t==="light"||t==="dark")document.querySelector('meta[name="color-scheme"]').content=t}catch(e){}`;
const BOOT_HASH = createHash('sha256').update(BOOT).digest('base64');

const CSP = [
  "default-src 'self'",
  `script-src 'self' 'wasm-unsafe-eval' 'sha256-${BOOT_HASH}'`,
  "style-src 'self'",
  "img-src 'self'",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'self'",
].join('; ');

export function layout({
  title,
  body,
  nav = '',
  aside = '',
  index = false,
  group = '',
  kind = '',
  areas = [],
}) {
  const main = index
    ? `<main id="main" data-pagefind-body>
${group ? `<span hidden data-pagefind-filter="area">${esc(group)}</span><span hidden data-pagefind-filter="kind">${esc(kind)}</span>` : ''}${body}</main>`
    : `<main id="main">${body}</main>`;
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${CSP}">
<meta name="referrer" content="strict-origin-when-cross-origin">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light dark">
<script>${BOOT}</script>
<title>${esc(title === SITE_NAME ? title : `${title} · ${SITE_NAME}`)}</title>
<link rel="stylesheet" href="/_assets/site.css">
<script type="module" src="/_assets/site.js"></script>
</head>
<body>
<a class="skip" href="#main">Skip to content</a>
<header>
<a class="brand" href="/">${SITE_NAME}</a>
<nav aria-label="Site"><a href="/a-z/">All pages</a> <a href="/map/">Map</a> <a href="/about/">About</a></nav>
<button type="button" id="ui--search-open" hidden>Search <kbd>/</kbd></button>
<button type="button" id="ui--theme" hidden>Theme: system</button>
</header>
<div class="frame${nav ? ' has-nav' : ''}${aside ? ' has-aside' : ''}">
${nav}
${main}
${aside}
</div>
<dialog id="ui--search" closedby="any" aria-label="Search">
<form method="dialog"><button>Close</button></form>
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
</body>
</html>
`;
}
