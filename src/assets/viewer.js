// Pictures, PDF files and wide code open in a viewer over the page. Without this file a picture is a
// picture and a link to a file opens the file.

const shots = [...document.querySelectorAll('main img[src^="/_img/"]')].filter(
  // not the fan of variants: its pictures are links to other pages
  (img) => !img.closest('a, .family'),
);
const files = [...document.querySelectorAll('main a[href^="/_files/"][href$=".pdf"]')];

const el = (tag, props = {}, ...children) => {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
};

let dialog;
let stage;
let caption;
let original;
let index = 0;
let zoom = 1;

function build() {
  const button = (label, text, act) => {
    const node = el('button', { type: 'button', className: 'btn', textContent: text });
    node.setAttribute('aria-label', label);
    node.addEventListener('click', act);
    return node;
  };
  stage = el('div', { className: 'viewer-stage' });
  stage.tabIndex = 0;
  caption = el('p', { className: 'viewer-caption' });
  caption.setAttribute('role', 'status');
  original = el('a', { className: 'btn', textContent: 'Open file' });
  const bar = el(
    'div',
    { className: 'viewer-bar' },
    button('Previous picture', '←', () => step(-1)),
    button('Next picture', '→', () => step(1)),
    button('Zoom out', '−', () => scale(zoom / 1.4)),
    button('Fit to window', 'Fit', () => scale(1)),
    button('Zoom in', '+', () => scale(zoom * 1.4)),
    caption,
    original,
    button('Close the viewer', 'Close', () => dialog.close()),
  );
  dialog = el('dialog', { className: 'viewer' }, bar, stage);
  dialog.setAttribute('aria-label', 'Viewer');
  dialog.setAttribute('closedby', 'any');
  dialog.addEventListener('keydown', (event) => {
    if (event.key === 'ArrowRight') step(1);
    else if (event.key === 'ArrowLeft') step(-1);
    else if (event.key === '+' || event.key === '=') scale(zoom * 1.4);
    else if (event.key === '-') scale(zoom / 1.4);
    else if (event.key === '0') scale(1);
    else return;
    event.preventDefault();
  });
  stage.addEventListener('dblclick', () => scale(zoom === 1 ? 2 : 1));
  document.body.append(dialog);
}

function scale(value) {
  const img = stage.querySelector('img');
  if (!img) return;
  zoom = Math.min(8, Math.max(1, value));
  stage.classList.toggle('is-zoomed', zoom > 1);
  // fitted: the picture is never larger than the stage; zoomed: a multiple of that, scrolled inside the stage
  img.style.width = zoom > 1 ? `${zoom * 100}%` : '';
}

function step(by) {
  if (!stage.querySelector('img') || shots.length < 2) return;
  show((index + by + shots.length) % shots.length);
}

function show(at) {
  index = at;
  const from = shots[at];
  const img = el('img', { src: from.currentSrc || from.src, alt: from.alt });
  stage.replaceChildren(img);
  dialog.classList.remove('is-file');
  scale(1);
  caption.textContent = `${at + 1} of ${shots.length}${from.alt ? ` · ${from.alt}` : ''}`;
  original.href = img.src;
}

function open(act) {
  if (!dialog) build();
  act();
  if (!dialog.open) dialog.showModal();
  stage.focus();
}

shots.forEach((img, at) => {
  // a link around the picture: reachable with the keyboard, and the picture itself without script
  // an icon or a logo has a shape of its own (round corners, a transparent ground): no frame around it
  const small =
    Number(img.getAttribute('width')) <= 256 && Number(img.getAttribute('height')) <= 256;
  const link = el('a', { href: img.src, className: small ? 'shot shot-icon' : 'shot' });
  link.setAttribute('aria-label', `Open picture${img.alt ? `: ${img.alt}` : ''}`);
  img.replaceWith(link);
  link.append(img);
  link.addEventListener('click', (event) => {
    if (event.ctrlKey || event.metaKey || event.shiftKey) return;
    event.preventDefault();
    open(() => show(at));
  });
});

for (const link of files) {
  link.addEventListener('click', (event) => {
    if (event.ctrlKey || event.metaKey || event.shiftKey) return;
    event.preventDefault();
    open(() => {
      const frame = el('iframe', { src: link.href, title: link.textContent });
      stage.replaceChildren(frame);
      dialog.classList.add('is-file');
      stage.classList.remove('is-zoomed');
      caption.textContent = link.textContent;
      original.href = link.href;
    });
  });
}
