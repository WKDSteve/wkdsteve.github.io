// The variants of one app (desktop, phone, web, Neovim) are repositories of their own. Which of them belong
// together is read from their names, among the repositories of the allow list only, and the page of each
// shows the others as a fan of icons beside its own.
import { esc } from './render.mjs';

// in the order the fan shows them
const VARIANTS = [
  ['-desktop', 'Desktop'],
  ['-mobile', 'Mobile'],
  ['-web', 'Web'],
  ['.nvim', 'nvim'],
];

/** `tasks-desktop` → `{ base: 'tasks', label: 'Desktop', rank: 0 }`; a name without such an ending: null. */
export function variantOf(name) {
  const rank = VARIANTS.findIndex(
    ([ending]) => name.length > ending.length && name.toLowerCase().endsWith(ending),
  );
  if (rank < 0) return null;
  const [ending, label] = VARIANTS[rank];
  return { base: name.slice(0, -ending.length).toLowerCase(), label, rank };
}

/**
 * Name of a repository → its family `{ base, members: [{ name, label }] }`, itself included. A repository
 * that is the only variant among `names` has no family.
 */
export function families(names) {
  const byBase = new Map();
  for (const name of names) {
    const variant = variantOf(name);
    if (!variant) continue;
    if (!byBase.has(variant.base)) byBase.set(variant.base, []);
    byBase.get(variant.base).push({ name, ...variant });
  }
  const out = new Map();
  for (const [base, list] of byBase) {
    if (list.length < 2) continue;
    const members = list
      .sort((a, b) => a.rank - b.rank || a.name.localeCompare(b.name))
      .map(({ name, label }) => ({ name, label }));
    for (const { name } of members) out.set(name, { base, members });
  }
  return out;
}

// the size the fan shows first; a larger file only where the repository has no other
const SIZES = [128, 192, 180, 256];

/** The icon of a repository among its tracked `files` (`assets/icons/<name>/png/<name>-128.png`), or null. */
export function iconOf(files, name) {
  const slug = name.replace(/\./g, '-');
  for (const size of SIZES) {
    const path = `assets/icons/${slug}/png/${slug}-${size}.png`;
    if (files.has(path)) return path;
  }
  return null;
}

/** The icon of a repository at `size` px, or its first letter where it has none: never an empty place. */
export const picture = (name, src, size, alt, lazy = '') =>
  src
    ? `<img src="${esc(src)}" alt="${esc(alt)}" width="${size}" height="${size}"${lazy} decoding="async">`
    : `<span class="family-tile"${alt ? ` role="img" aria-label="${esc(alt)}"` : ' aria-hidden="true"'}>${esc(name[0].toUpperCase())}</span>`;

/**
 * The fan on the page of `name`: its own icon, and a link per other variant. `icons` maps a name to the
 * address of its icon (missing: the letter). The links are always in the page, so the keyboard, a reader and
 * a phone reach them; that they fold away until the pointer is on the icon is a matter of the stylesheet.
 * `card`: the small fan on a tile of the overview.
 */
export function familyNav(name, family, icons, { card = false } = {}) {
  const others = family.members.filter((m) => m.name !== name);
  // on a tile of the overview: the others only (the tile shows its own icon beside its name), small, without
  // words (a link names its repository), and loaded when the tile comes near
  if (card) {
    const lazy = ' loading="lazy"';
    const small = others
      .map(
        (m) =>
          `<li><a href="/r/${esc(m.name)}/" aria-label="${esc(m.name)}" title="${esc(m.name)}">${picture(m.name, icons.get(m.name), 28, '', lazy)}</a></li>`,
      )
      .join('');
    return `<nav class="family family-card" aria-label="Variants of ${esc(family.base)}"><ul>${small}</ul></nav>`;
  }
  const links = others
    .map(
      (m) =>
        `<li><a href="/r/${esc(m.name)}/" aria-label="${esc(m.name)}">${picture(m.name, icons.get(m.name), 56, '')}<span>${esc(m.label)}</span></a></li>`,
    )
    .join('');
  return `<nav class="family" aria-label="Variants of ${esc(family.base)}" data-pagefind-ignore><span class="family-own">${picture(name, icons.get(name), 128, name)}<span class="family-more" aria-hidden="true">+${others.length}</span></span><ul>${links}</ul></nav>`;
}
