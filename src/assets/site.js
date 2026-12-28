// Theme switch and search. Reading the site works without this file.
const theme = document.querySelector('#ui--theme');
const meta = document.querySelector('meta[name="color-scheme"]');
const NAMES = { 'light dark': 'system', light: 'light', dark: 'dark' };
const NEXT = { 'light dark': 'light', light: 'dark', dark: 'light dark' };

// the manual switch needs light-dark(); without it the system setting stays in charge
if (CSS.supports('color', 'light-dark(red, red)')) {
  const show = () => {
    theme.textContent = `Theme: ${NAMES[meta.content]}`;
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

let pagefind;
let latest = 0;

function show() {
  if (!dialog.open) dialog.showModal();
  input.select();
}

async function search() {
  const run = ++latest;
  const term = input.value.trim();
  if (!term) {
    results.replaceChildren();
    status.textContent = '';
    return;
  }
  try {
    pagefind ??= await import('/pagefind/pagefind.js');
    const found = await pagefind.debouncedSearch(term);
    if (found === null || run !== latest) return;
    const data = await Promise.all(found.results.slice(0, 20).map((r) => r.data()));
    if (run !== latest) return;
    results.replaceChildren(
      ...data.map((entry) => {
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
    status.textContent = `${found.results.length} results`;
  } catch {
    status.textContent = 'Search is not available.';
  }
}

open.hidden = false;
open.addEventListener('click', show);
input.addEventListener('input', search);
document.addEventListener('keydown', (event) => {
  const typing = event.target.closest?.('input, textarea, select, [contenteditable]');
  const slash = event.key === '/' && !typing;
  const command = event.key === 'k' && (event.ctrlKey || event.metaKey);
  if (slash || command) {
    event.preventDefault();
    show();
  }
});

// closedby="any" is not everywhere yet: a click on the backdrop closes the dialog there too
if (!('closedBy' in HTMLDialogElement.prototype)) {
  dialog.addEventListener('click', (event) => {
    if (event.target !== dialog) return;
    const box = dialog.getBoundingClientRect();
    const inside =
      event.clientX >= box.left &&
      event.clientX <= box.right &&
      event.clientY >= box.top &&
      event.clientY <= box.bottom;
    if (!inside) dialog.close();
  });
}

// on a narrow screen the page lists start closed
if (matchMedia('(max-width: 61.99rem)').matches) {
  for (const details of document.querySelectorAll('.side details')) details.open = false;
}
