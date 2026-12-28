// Theme switch, search and the help dialog; the shell and what a page needs are loaded from here.
// Reading the site works without this file.
import { liveSearch } from './search.js';

const theme = document.querySelector('#ui--theme');
const meta = document.querySelector('meta[name="color-scheme"]');
const NAMES = { 'light dark': 'system', light: 'light', dark: 'dark' };
const NEXT = { 'light dark': 'light', light: 'dark', dark: 'light dark' };

// the manual switch needs light-dark(); without it the system setting stays in charge
if (CSS.supports('color', 'light-dark(red, red)')) {
  const show = () => {
    theme.lastElementChild.textContent = `Theme: ${NAMES[meta.content]}`;
  };
  theme.hidden = false;
  show();
  theme.addEventListener('click', () => {
    meta.content = NEXT[meta.content];
    try {
      if (meta.content === 'light dark') localStorage.removeItem('color-scheme');
      else localStorage.setItem('color-scheme', meta.content);
    } catch {
      // private window: the choice lasts for this page
    }
    show();
  });
}

const dialog = document.querySelector('#ui--search');
const open = document.querySelector('#ui--search-open');
const input = document.querySelector('#ui--q');
const results = document.querySelector('#ui--results');
const status = document.querySelector('#ui--status');

const search = liveSearch({
  load: () => import('/pagefind/pagefind.js'),
  show({ status: text, entries }) {
    status.textContent = text;
    if (!entries) return;
    results.replaceChildren(
      ...entries.map((entry) => {
        const item = document.createElement('li');
        const link = document.createElement('a');
        link.href = entry.url;
        link.textContent = entry.meta.title ?? entry.url;
        const excerpt = document.createElement('div');
        // Pagefind escapes the page text and adds only <mark>
        excerpt.innerHTML = entry.excerpt;
        item.append(link, excerpt);
        return item;
      }),
    );
  },
});

function show() {
  if (!dialog.open) dialog.showModal();
  input.select();
  search.warmUp();
}

for (const button of [open, document.querySelector('#ui--search-tab')]) {
  button.hidden = false;
  button.addEventListener('click', show);
}

const keys = document.querySelector('#ui--keys');
const keysOpen = document.querySelector('#ui--keys-open');
keysOpen.hidden = false;
const openKeys = () => {
  if (!keys.open) keys.showModal();
};
// the button opens the dialog by itself where the browser knows command buttons
if (!('commandForElement' in HTMLButtonElement.prototype))
  keysOpen.addEventListener('click', openKeys);
const area = document.querySelector('#ui--area');
const kind = document.querySelector('#ui--kind');
const update = () => search.input(input.value, { area: area.value, kind: kind.value });
input.addEventListener('input', update);
area.addEventListener('change', update);
kind.addEventListener('change', update);
document.addEventListener('keydown', (event) => {
  const typing = event.target.closest?.('input, textarea, select, [contenteditable]');
  const slash = event.key === '/' && !typing;
  const command = event.key === 'k' && (event.ctrlKey || event.metaKey);
  if (slash || command) {
    event.preventDefault();
    show();
  } else if (event.key === '?' && !typing) {
    openKeys();
  }
});

// closedby="any" is not everywhere yet: a click on the backdrop closes a dialog there too
if (!('closedBy' in HTMLDialogElement.prototype)) {
  document.addEventListener('click', (event) => {
    const box = event.target;
    if (!(box instanceof HTMLDialogElement) || box.getAttribute('closedby') !== 'any') return;
    const at = box.getBoundingClientRect();
    const inside =
      event.clientX >= at.left &&
      event.clientX <= at.right &&
      event.clientY >= at.top &&
      event.clientY <= at.bottom;
    if (!inside) box.close();
  });
}

// each part only where a page has a use for it
import('./shell.js');
if (document.querySelector('main img[src^="/_img/"], main a[href^="/_files/"]'))
  import('./viewer.js');
if (document.querySelector('main table, main pre')) import('./tables.js');
