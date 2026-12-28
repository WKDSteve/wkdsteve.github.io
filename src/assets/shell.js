// The shell: fold the rail, show and hide the two panels, mark the section that is being read.
// Without this file the panels stand below the text and every link works.

const root = document.documentElement;
const shell = document.querySelector('.shell');
const panels = {
  side: document.querySelector('#ui--side'),
  insp: document.querySelector('#ui--insp'),
};
const openers = {
  side: document.querySelector('#ui--side-open'),
  insp: document.querySelector('#ui--insp-open'),
};

function remember(key, value) {
  if (value) root.setAttribute(`data-${key}`, value);
  else root.removeAttribute(`data-${key}`);
  try {
    const all = JSON.parse(localStorage.getItem('shell') || '{}');
    if (value) all[key] = value;
    else delete all[key];
    localStorage.setItem('shell', JSON.stringify(all));
  } catch {
    // private window: the choice lasts for this page
  }
}

const fold = document.querySelector('#ui--rail-fold');
const showFold = () => {
  const folded = root.dataset.rail === 'icons';
  fold.setAttribute('aria-pressed', String(folded));
  fold.title = folded ? 'Show the names' : 'Fold to icons';
};
fold.hidden = false;
showFold();
fold.addEventListener('click', () => {
  remember('rail', root.dataset.rail === 'icons' ? '' : 'icons');
  showFold();
});

// the width class comes from the stylesheet, so script and layout never disagree
const mode = () => getComputedStyle(shell).getPropertyValue('--mode').trim();
const canDrawer = 'showPopover' in HTMLElement.prototype;
let drawer = null;

function closeDrawer(focus = true) {
  if (!drawer) return;
  const { panel, key } = drawer;
  drawer = null;
  panel.classList.remove('is-open');
  if (panel.matches(':popover-open')) panel.hidePopover();
  for (const el of shell.children) el.inert = false;
  if (focus) openers[key]?.focus();
}

function openDrawer(key) {
  const panel = panels[key];
  closeDrawer(false);
  drawer = { panel, key };
  panel.showPopover();
  panel.classList.add('is-open');
  // modal by hand: a popover leaves the rest of the page reachable
  for (const el of shell.children) if (el !== panel) el.inert = true;
  panel.focus();
}

function layout() {
  const drawers = canDrawer && mode() !== 'wide';
  root.classList.toggle('drawers', drawers);
  if (!drawers) closeDrawer(false);
  for (const [key, panel] of Object.entries(panels)) {
    if (!panel) continue;
    if (drawers) {
      if (panel.getAttribute('popover') !== 'manual') panel.setAttribute('popover', 'manual');
      panel.setAttribute('role', 'dialog');
      panel.setAttribute('aria-modal', 'true');
    } else {
      for (const name of ['popover', 'role', 'aria-modal']) panel.removeAttribute(name);
    }
    const close = panel.querySelector('[data-close]');
    close.hidden = !drawers && mode() !== 'wide';
    openers[key]?.setAttribute('aria-expanded', String(!drawers && root.dataset[key] !== 'off'));
  }
}

for (const [key, panel] of Object.entries(panels)) {
  if (!panel) continue;
  openers[key].addEventListener('click', (event) => {
    if (root.classList.contains('drawers')) {
      event.preventDefault();
      openDrawer(key);
    } else if (mode() === 'wide') {
      event.preventDefault();
      remember(key, '');
      layout();
      panel.focus();
    }
    // otherwise the link jumps to the panel below the text
  });
  panel.querySelector('[data-close]').addEventListener('click', () => {
    if (drawer) return closeDrawer();
    remember(key, 'off');
    layout();
    openers[key].focus();
  });
  // a link to a place on this page closes the drawer it was picked in
  panel.addEventListener('click', (event) => {
    if (drawer && event.target.closest('a')) closeDrawer(false);
  });
}
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && drawer) closeDrawer();
});
document.addEventListener('pointerdown', (event) => {
  if (drawer && !drawer.panel.contains(event.target)) closeDrawer();
});
new ResizeObserver(layout).observe(shell);
layout();

// the outline follows the text: the last heading above the upper quarter of the window is the current one
const links = [...document.querySelectorAll('.toc a')]
  .map((link) => [document.getElementById(decodeURIComponent(link.hash.slice(1))), link])
  .filter(([heading]) => heading);
if (links.length) {
  let waiting = false;
  const mark = () => {
    waiting = false;
    const line = innerHeight / 4;
    let current = links[0][1];
    for (const [heading, link] of links) {
      if (heading.getBoundingClientRect().top > line) break;
      current = link;
    }
    for (const [, link] of links) {
      if (link === current) link.setAttribute('aria-current', 'true');
      else link.removeAttribute('aria-current');
    }
  };
  addEventListener(
    'scroll',
    () => {
      if (waiting) return;
      waiting = true;
      requestAnimationFrame(mark);
    },
    { passive: true },
  );
  mark();
}

// the page list opens where the reader is
document.querySelector('.side [aria-current="page"]')?.scrollIntoView({ block: 'nearest' });
